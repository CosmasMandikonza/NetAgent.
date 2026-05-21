"""Entry point for running the probe agent as `python -m src`."""

import asyncio
from .probe_loop import main

if __name__ == "__main__":
    asyncio.run(main())
