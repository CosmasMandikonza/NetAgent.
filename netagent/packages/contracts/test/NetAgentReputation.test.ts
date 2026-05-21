import { expect } from "chai";
import { ethers } from "hardhat";
import { NetAgentReputation } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("NetAgentReputation", function () {
  let reputation: NetAgentReputation;
  let owner: HardhatEthersSigner;
  let probe1: HardhatEthersSigner;
  let probe2: HardhatEthersSigner;
  let serviceA: HardhatEthersSigner;
  let serviceB: HardhatEthersSigner;
  let serviceC: HardhatEthersSigner;
  let randomUser: HardhatEthersSigner;

  const ZERO_BYTES32 = ethers.ZeroHash;

  beforeEach(async function () {
    [owner, probe1, probe2, serviceA, serviceB, serviceC, randomUser] =
      await ethers.getSigners();

    const Factory = await ethers.getContractFactory("NetAgentReputation");
    reputation = await Factory.deploy();
    await reputation.waitForDeployment();
  });

  // ─── Helper: register a service as owner ─────────────────────────────────

  async function registerService(
    svc: HardhatEthersSigner,
    name: string,
    endpoint: string,
    category: string
  ) {
    return reputation.registerService(
      svc.address,
      name,
      endpoint,
      category,
      svc.address
    );
  }

  // ─── Helper: record a probe as an authorized prober ──────────────────────

  async function recordProbe(
    prober: HardhatEthersSigner,
    svc: HardhatEthersSigner,
    success: boolean,
    latencyMs: number,
    qualityBps: number,
    txRef: string = ZERO_BYTES32
  ) {
    return reputation
      .connect(prober)
      .recordProbe(svc.address, success, latencyMs, qualityBps, txRef);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // registerService
  // ═══════════════════════════════════════════════════════════════════════════

  describe("registerService", function () {
    it("should allow the owner to register a service", async function () {
      await expect(registerService(serviceA, "DataExtract", "https://data.example.com", "data"))
        .to.emit(reputation, "ServiceRegistered")
        .withArgs(serviceA.address, "DataExtract", "https://data.example.com", "data");

      const record = await reputation.serviceRecords(serviceA.address);
      expect(record.name).to.equal("DataExtract");
      expect(record.endpoint).to.equal("https://data.example.com");
      expect(record.category).to.equal("data");
      expect(record.wallet).to.equal(serviceA.address);
      expect(record.active).to.be.true;
      expect(record.registeredAt).to.be.gt(0);
    });

    it("should revert if a non-owner calls registerService", async function () {
      await expect(
        reputation
          .connect(randomUser)
          .registerService(serviceA.address, "Svc", "https://s.co", "cat", serviceA.address)
      ).to.be.revertedWithCustomError(reputation, "NotOwner");
    });

    it("should revert on duplicate registration", async function () {
      await registerService(serviceA, "Svc", "https://s.co", "data");
      await expect(
        registerService(serviceA, "Svc2", "https://s2.co", "data")
      ).to.be.revertedWithCustomError(reputation, "ServiceAlreadyRegistered");
    });

    it("should revert on zero address", async function () {
      await expect(
        reputation.registerService(ethers.ZeroAddress, "Svc", "https://s.co", "data", ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(reputation, "ZeroAddress");
    });

    it("should revert on empty name", async function () {
      await expect(
        reputation.registerService(serviceA.address, "", "https://s.co", "data", serviceA.address)
      ).to.be.revertedWithCustomError(reputation, "EmptyName");
    });

    it("should revert on empty endpoint", async function () {
      await expect(
        reputation.registerService(serviceA.address, "Svc", "", "data", serviceA.address)
      ).to.be.revertedWithCustomError(reputation, "EmptyEndpoint");
    });

    it("should appear in getAllServices after registration", async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await registerService(serviceB, "SvcB", "https://b.co", "ai");

      const allServices = await reputation.getAllServices();
      expect(allServices).to.deep.equal([serviceA.address, serviceB.address]);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // authorizeProbe / revokeProbe
  // ═══════════════════════════════════════════════════════════════════════════

  describe("authorizeProbe", function () {
    it("should allow the owner to authorize a probe", async function () {
      await reputation.authorizeProbe(probe1.address);
      expect(await reputation.authorizedProbes(probe1.address)).to.be.true;
    });

    it("should revert if a non-owner tries to authorize", async function () {
      await expect(
        reputation.connect(randomUser).authorizeProbe(probe1.address)
      ).to.be.revertedWithCustomError(reputation, "NotOwner");
    });

    it("should allow a probe to recordProbe after authorization", async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);

      await expect(
        recordProbe(probe1, serviceA, true, 100, 9000)
      ).to.emit(reputation, "ProbeRecorded");
    });
  });

  describe("revokeProbe", function () {
    it("should revoke probe authorization", async function () {
      await reputation.authorizeProbe(probe1.address);
      await reputation.revokeProbe(probe1.address);
      expect(await reputation.authorizedProbes(probe1.address)).to.be.false;
    });

    it("should prevent recordProbe after revocation", async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
      await reputation.revokeProbe(probe1.address);

      await expect(
        recordProbe(probe1, serviceA, true, 100, 9000)
      ).to.be.revertedWithCustomError(reputation, "NotAuthorizedProbe");
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // recordProbe
  // ═══════════════════════════════════════════════════════════════════════════

  describe("recordProbe", function () {
    beforeEach(async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
    });

    it("should revert if called by an unauthorized probe", async function () {
      await expect(
        recordProbe(randomUser, serviceA, true, 100, 9000)
      ).to.be.revertedWithCustomError(reputation, "NotAuthorizedProbe");
    });

    it("should revert if the service is not registered", async function () {
      await expect(
        recordProbe(probe1, serviceC, true, 100, 9000)
      ).to.be.revertedWithCustomError(reputation, "ServiceNotRegistered");
    });

    it("should update stats correctly on a successful probe", async function () {
      await recordProbe(probe1, serviceA, true, 200, 9500);

      const stats = await reputation.serviceStats(serviceA.address);
      expect(stats.totalProbes).to.equal(1);
      expect(stats.successCount).to.equal(1);
      expect(stats.totalLatencyMs).to.equal(200);
      expect(stats.totalQualityBps).to.equal(9500);
      expect(stats.lastProbeTime).to.be.gt(0);
    });

    it("should update stats correctly on a failed probe", async function () {
      await recordProbe(probe1, serviceA, false, 5000, 1000);

      const stats = await reputation.serviceStats(serviceA.address);
      expect(stats.totalProbes).to.equal(1);
      expect(stats.successCount).to.equal(0);
      expect(stats.totalLatencyMs).to.equal(5000);
      expect(stats.totalQualityBps).to.equal(1000);
    });

    it("should accumulate stats across multiple probes", async function () {
      await recordProbe(probe1, serviceA, true, 100, 9000);
      await recordProbe(probe1, serviceA, true, 200, 8000);
      await recordProbe(probe1, serviceA, false, 5000, 1000);

      const stats = await reputation.serviceStats(serviceA.address);
      expect(stats.totalProbes).to.equal(3);
      expect(stats.successCount).to.equal(2);
      expect(stats.totalLatencyMs).to.equal(5300);
      expect(stats.totalQualityBps).to.equal(18000);
    });

    it("should emit ProbeRecorded event with correct parameters", async function () {
      await expect(recordProbe(probe1, serviceA, true, 150, 9200, ethers.keccak256(Buffer.from("tx1"))))
        .to.emit(reputation, "ProbeRecorded")
        .withArgs(
          serviceA.address,
          probe1.address,
          true,
          150,
          9200,
          ethers.keccak256(Buffer.from("tx1")),
          (val: bigint) => val > 0n
        );
    });

    it("should support ring buffer: overwrite oldest after 100 entries", async function () {
      // Insert 105 probes
      for (let i = 0; i < 105; i++) {
        await recordProbe(probe1, serviceA, true, 100 + i, 9000);
      }

      const history = await reputation.getProbeHistory(serviceA.address, 100);
      expect(history.length).to.equal(100);

      // The newest entry should have latencyMs = 100 + 104 = 204
      expect(history[0].latencyMs).to.equal(204);

      // The oldest entry in the buffer should be entry #5 (0-indexed), latencyMs = 100 + 5 = 105
      expect(history[99].latencyMs).to.equal(105);

      // Stats should still reflect all 105 probes
      const stats = await reputation.serviceStats(serviceA.address);
      expect(stats.totalProbes).to.equal(105);
    });

    it("should return empty array for getProbeHistory on a service with no probes", async function () {
      const history = await reputation.getProbeHistory(serviceB.address, 10);
      expect(history.length).to.equal(0);
    });

    it("should respect the limit parameter in getProbeHistory", async function () {
      for (let i = 0; i < 10; i++) {
        await recordProbe(probe1, serviceA, true, 100 + i, 9000);
      }

      const history = await reputation.getProbeHistory(serviceA.address, 3);
      expect(history.length).to.equal(3);
      // Newest first
      expect(history[0].latencyMs).to.equal(109);
      expect(history[1].latencyMs).to.equal(108);
      expect(history[2].latencyMs).to.equal(107);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // getCompositeScore
  // ═══════════════════════════════════════════════════════════════════════════

  describe("getCompositeScore", function () {
    beforeEach(async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
    });

    it("should return 0 for a service with zero probes", async function () {
      const score = await reputation.getCompositeScore(serviceA.address);
      expect(score).to.equal(0);
    });

    it("should return the correct weighted composite score", async function () {
      // 10 probes: all successful, avg latency 200ms, avg quality 9000 bps
      for (let i = 0; i < 10; i++) {
        await recordProbe(probe1, serviceA, true, 200, 9000);
      }

      const score = await reputation.getCompositeScore(serviceA.address);

      // reliability = 10/10 * 10000 = 10000
      // quality = 9000
      // speed = avgLatency 200ms < 300ms → 10000
      // composite = (10000*60 + 9000*25 + 10000*15) / 10000
      //           = (600000 + 225000 + 150000) / 10000
      //           = 975000 / 10000 = 97 (97.5 truncated)
      // Wait, let's recalculate with bps:
      // composite = (10000*60 + 9000*25 + 10000*15) / 10000 = 9750 bps
      expect(score).to.equal(9750);
    });

    it("should handle mixed success/failure probes", async function () {
      // 8 success, 2 failure → reliability = 8000
      for (let i = 0; i < 8; i++) {
        await recordProbe(probe1, serviceA, true, 200, 9000);
      }
      for (let i = 0; i < 2; i++) {
        await recordProbe(probe1, serviceA, false, 2000, 2000);
      }

      const score = await reputation.getCompositeScore(serviceA.address);

      // reliability = 8/10 * 10000 = 8000
      // quality = (8*9000 + 2*2000) / 10 = 76000/10 = 7600
      // avgLatency = (8*200 + 2*2000) / 10 = 5600/10 = 560ms → speed = 7000
      // composite = (8000*60 + 7600*25 + 7000*15) / 100 = 775000/100 = 7750 bps
      expect(score).to.equal(7750);
    });

    it("should return low score for slow, low-quality, unreliable service", async function () {
      // All failures, high latency, low quality
      for (let i = 0; i < 10; i++) {
        await recordProbe(probe1, serviceA, false, 5000, 1000);
      }

      const score = await reputation.getCompositeScore(serviceA.address);

      // reliability = 0/10 * 10000 = 0
      // quality = 1000
      // speed = avgLatency 5000ms → 1000
      // composite = (0*60 + 1000*25 + 1000*15) / 100 = 40000/100 = 400 bps
      expect(score).to.equal(400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // isHealthy
  // ═══════════════════════════════════════════════════════════════════════════

  describe("isHealthy", function () {
    beforeEach(async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
    });

    it("should return false with zero probes", async function () {
      expect(await reputation.isHealthy(serviceA.address)).to.be.false;
    });

    it("should return false with fewer than 5 probes", async function () {
      for (let i = 0; i < 4; i++) {
        await recordProbe(probe1, serviceA, true, 100, 9000);
      }
      expect(await reputation.isHealthy(serviceA.address)).to.be.false;
    });

    it("should return true after 5 successful fast probes", async function () {
      for (let i = 0; i < 5; i++) {
        await recordProbe(probe1, serviceA, true, 100, 9000);
      }
      expect(await reputation.isHealthy(serviceA.address)).to.be.true;
    });

    it("should return false if composite score < 5000", async function () {
      // 5 probes: 3 success, 2 failure, high latency, low quality
      for (let i = 0; i < 3; i++) {
        await recordProbe(probe1, serviceA, true, 3000, 1000);
      }
      for (let i = 0; i < 2; i++) {
        await recordProbe(probe1, serviceA, false, 5000, 500);
      }
      // reliability = 3/5 * 10000 = 6000, quality ~ 800, speed = 1000 (avg latency > 3s)
      // composite = (6000*60 + 800*25 + 1000*15)/10000 = (360000 + 20000 + 15000)/10000 = 3950 bps
      // 3950 < 5000 → not healthy
      expect(await reputation.isHealthy(serviceA.address)).to.be.false;
    });

    it("should return false if fewer than 3 of last 5 probes succeeded", async function () {
      // 5 probes but only 2 successes in the last 5
      for (let i = 0; i < 2; i++) {
        await recordProbe(probe1, serviceA, true, 100, 9000);
      }
      for (let i = 0; i < 3; i++) {
        await recordProbe(probe1, serviceA, false, 100, 9000);
      }
      // Only 2 of last 5 succeeded → not healthy even if score might be >= 5000
      expect(await reputation.isHealthy(serviceA.address)).to.be.false;
    });

    it("should return true with exactly 3 of last 5 successes and score >= 5000", async function () {
      // Set up 3 successes and 2 failures, but keep latency low and quality high
      // to ensure composite score >= 5000
      for (let i = 0; i < 3; i++) {
        await recordProbe(probe1, serviceA, true, 100, 10000);
      }
      for (let i = 0; i < 2; i++) {
        await recordProbe(probe1, serviceA, false, 500, 10000);
      }
      // reliability = 3/5 * 10000 = 6000
      // quality = 10000
      // avgLatency = (3*100 + 2*500)/5 = 1300/5 = 260ms → speed = 10000
      // composite = (6000*60 + 10000*25 + 10000*15)/10000 = 8600 bps → >= 5000
      // 3 of last 5 succeeded → healthy
      expect(await reputation.isHealthy(serviceA.address)).to.be.true;
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // deregisterService
  // ═══════════════════════════════════════════════════════════════════════════

  describe("deregisterService", function () {
    beforeEach(async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await registerService(serviceB, "SvcB", "https://b.co", "ai");
    });

    it("should allow the owner to deregister a service", async function () {
      await expect(reputation.deregisterService(serviceA.address))
        .to.emit(reputation, "ServiceStatusChanged")
        .withArgs(serviceA.address, false);

      const record = await reputation.serviceRecords(serviceA.address);
      expect(record.active).to.be.false;
    });

    it("should revert if a non-owner tries to deregister", async function () {
      await expect(
        reputation.connect(randomUser).deregisterService(serviceA.address)
      ).to.be.revertedWithCustomError(reputation, "NotOwner");
    });

    it("should revert if the service is not registered", async function () {
      await expect(
        reputation.deregisterService(serviceC.address)
      ).to.be.revertedWithCustomError(reputation, "ServiceNotRegistered");
    });

    it("should exclude deregistered services from getAllServices", async function () {
      await reputation.deregisterService(serviceA.address);

      const allServices = await reputation.getAllServices();
      expect(allServices).to.deep.equal([serviceB.address]);
    });

    it("should prevent recording probes for a deregistered service", async function () {
      await reputation.authorizeProbe(probe1.address);
      await reputation.deregisterService(serviceA.address);

      await expect(
        recordProbe(probe1, serviceA, true, 100, 9000)
      ).to.be.revertedWithCustomError(reputation, "ServiceNotRegistered");
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // View helpers: getReliability, getAvgLatency, getAvgQuality
  // ═══════════════════════════════════════════════════════════════════════════

  describe("view helpers", function () {
    beforeEach(async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
    });

    it("getReliability returns 0 for zero probes", async function () {
      expect(await reputation.getReliability(serviceA.address)).to.equal(0);
    });

    it("getReliability returns correct bps", async function () {
      await recordProbe(probe1, serviceA, true, 100, 9000);
      await recordProbe(probe1, serviceA, true, 100, 9000);
      await recordProbe(probe1, serviceA, false, 100, 9000);
      // 2/3 * 10000 = 6666 (integer division)
      expect(await reputation.getReliability(serviceA.address)).to.equal(6666);
    });

    it("getAvgLatency returns 0 for zero probes", async function () {
      expect(await reputation.getAvgLatency(serviceA.address)).to.equal(0);
    });

    it("getAvgLatency returns correct average", async function () {
      await recordProbe(probe1, serviceA, true, 200, 9000);
      await recordProbe(probe1, serviceA, true, 400, 9000);
      expect(await reputation.getAvgLatency(serviceA.address)).to.equal(300);
    });

    it("getAvgQuality returns 0 for zero probes", async function () {
      expect(await reputation.getAvgQuality(serviceA.address)).to.equal(0);
    });

    it("getAvgQuality returns correct average", async function () {
      await recordProbe(probe1, serviceA, true, 100, 8000);
      await recordProbe(probe1, serviceA, true, 100, 6000);
      expect(await reputation.getAvgQuality(serviceA.address)).to.equal(7000);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // getServiceFull
  // ═══════════════════════════════════════════════════════════════════════════

  describe("getServiceFull", function () {
    it("should return record, stats, and score in one call", async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
      await recordProbe(probe1, serviceA, true, 100, 9000);

      const [record, stats, score] = await reputation.getServiceFull(serviceA.address);
      expect(record.name).to.equal("SvcA");
      expect(record.active).to.be.true;
      expect(stats.totalProbes).to.equal(1);
      expect(stats.successCount).to.equal(1);
      expect(score).to.be.gt(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Speed score thresholds
  // ═══════════════════════════════════════════════════════════════════════════

  describe("speed score thresholds", function () {
    beforeEach(async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
    });

    async function getSpeedForAvgLatency(latencyMs: number): Promise<number> {
      // Record 10 probes at given latency
      for (let i = 0; i < 10; i++) {
        await recordProbe(probe1, serviceA, true, latencyMs, 9000);
      }
      const score = await reputation.getCompositeScore(serviceA.address);

      // Reset: deploy fresh contract for next test
      const Factory = await ethers.getContractFactory("NetAgentReputation");
      reputation = await Factory.deploy();
      await reputation.waitForDeployment();
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);

      return Number(score);
    }

    it("<300ms latency should yield the highest speed score", async function () {
      // 10 probes at 200ms, all success, quality 9000
      for (let i = 0; i < 10; i++) {
        await recordProbe(probe1, serviceA, true, 200, 9000);
      }
      const score = await reputation.getCompositeScore(serviceA.address);
      // reliability=10000, quality=9000, speed=10000
      // composite = (10000*60 + 9000*25 + 10000*15)/10000 = 9750
      expect(score).to.equal(9750);
    });

    it("300-999ms latency should yield 7000 speed score", async function () {
      const Factory = await ethers.getContractFactory("NetAgentReputation");
      const fresh = await Factory.deploy();
      await fresh.waitForDeployment();
      await fresh.registerService(serviceA.address, "SvcA", "https://a.co", "data", serviceA.address);
      await fresh.authorizeProbe(probe1.address);

      for (let i = 0; i < 10; i++) {
        await fresh.connect(probe1).recordProbe(serviceA.address, true, 500, 9000, ZERO_BYTES32);
      }
      const score = await fresh.getCompositeScore(serviceA.address);
      // reliability=10000, quality=9000, speed=7000
      // composite = (10000*60 + 9000*25 + 7000*15)/100 = 930000/100 = 9300
      expect(score).to.equal(9300);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Multiple probers
  // ═══════════════════════════════════════════════════════════════════════════

  describe("multiple authorized probers", function () {
    it("should allow multiple probers to submit results", async function () {
      await registerService(serviceA, "SvcA", "https://a.co", "data");
      await reputation.authorizeProbe(probe1.address);
      await reputation.authorizeProbe(probe2.address);

      await recordProbe(probe1, serviceA, true, 100, 9000);
      await recordProbe(probe2, serviceA, true, 200, 8000);

      const stats = await reputation.serviceStats(serviceA.address);
      expect(stats.totalProbes).to.equal(2);
      expect(stats.successCount).to.equal(2);
    });
  });
});
