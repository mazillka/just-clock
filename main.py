import decky


class Plugin:
    async def _main(self):
        decky.logger.info("Just Clock loaded")

    async def _unload(self):
        decky.logger.info("Just Clock unloaded")
