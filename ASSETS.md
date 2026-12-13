# Studio artwork and resources

## Preview rendering

The preview targets the default English Java Edition 26.1.2 interface with CommandPrompter 3.4.0. Window bounds, control positions, texture crops and text metrics are taken from that client. [MC Assets](https://mcasset.cloud/26.1.2/assets/minecraft/textures/gui) provides a visual index of its GUI textures.

For custom items, the browser can [read a local resource pack](GUIDE.md#preview-a-resource-pack). It resolves item definitions and numeric variants against the imported models, textures and overlays for resource format 84.0. The built-in atlas supplies vanilla icons.

The [sample resource pack](public/studio-demo.zip) contains three original 16×16 pixel patterns and their model definitions. It references the client's default paper and diamond sword models for other values.

The build reads the [Java Edition client](https://piston-data.mojang.com/v1/objects/4e618f09a0c649dde3fdf829df443ce0b8831e65/client.jar) directly, checks its SHA-256 digest and extracts the GUI resources needed by the preview. The client and extracted resources are excluded from Git. The converter in `scripts/prepare-assets.mjs` preserves bitmap font advances, and `scripts/items.mjs` renders item icons from textures and block models. Animated items use one frame. Some special models and item tints are approximations. The server supplies player skins, resource packs, translations and configured defaults in a real play session.

Minecraft and its game resources belong to Mojang and Microsoft. This is an independent editor for CommandPrompter. It is not an official Minecraft product and is not approved by or associated with Mojang or Microsoft. The repository license applies to the Studio source. It does not grant rights to third-party artwork. The local interface fonts are Geist and Geist Mono, distributed by Fontsource under the SIL Open Font License.

The preset examples, schema and item catalogs in `fixtures/` come from the [CommandPrompter resources](https://github.com/CyR1en/CommandPrompter/tree/4253a44/prompt-paper/src/main/resources) at version 3.4.0, under the MIT license included here. The two YAML configuration fixtures use the same version's [configuration records and first-run examples](https://github.com/CyR1en/CommandPrompter/tree/00e17e6/prompt-paper/src/main/java/dev/cyr1en/promptpaper/config).

## Background plates

Both landscape examples are original illustrative backdrops. The interactive controls, text and item icons are separate live elements. The scene picker also accepts the user's own PNG, JPEG or WebP for the current session.

### Sunset Lake

Built-in image generation, saved as [public/alpine.webp](public/alpine.webp). Final prompt follows.

> Create a single stunning in-game landscape screenshot, landscape 3:2 format, of an entirely original Minecraft Java Edition world with warm high-end complementary-style shaders and default pixel textures. This is a full-bleed background plate for an inventory preview, with ABSOLUTELY NO user interface or text or framing, no inventory or HUD, no player, no hand, no people or animals, no characters, no crosshair. First person view from a gently elevated grass-block lakeshore looking across a broad blue lake at sunset, at the edge of a deep alpine spruce forest. Authentic actual game-like voxel geometry, with distinctive CUBIC chunky pixel textured blocks, blocky terraced mountain ridges catching purple-blue atmospheric haze in the far distance. Beautiful stepped block silhouettes of tall dark spruce pines on the LEFT and RIGHT banks framing the image. Warm golden glowing square sun just above distant mountains at x=33%, y=23% with a few long horizontal rectangular rosy peach clouds and a cool lavender periwinkle upper sky. The sky and distant skyline take up the top third. Reflections of amber light on blue water through the middle. Close, shadowy, crisp grass cubes with recognizable little pixel flowers, square grass tufts and patches of blocky dirt at the lower corners. Middle of frame calm, shadowy, relatively empty, low contrast. Lush, rich but tasteful, cinematic, nostalgic, peaceful. All objects in the scene must be made of blocks in one consistent Minecraft-like world, tree leaves should be clusters of green cubes, water may have fine shader ripples. Screenshot, not an illustration, painting, poster or logo.

### Plains

Built-in image generation, saved as [public/plains.webp](public/plains.webp). Final prompt follows.

> Full-bleed, landscape format, one clean first-person in-game Minecraft Java Edition screenshot of a brand new simple peaceful sunny green overworld plains biome world looking over a river and oak trees. Player stands in a short grass field with a few bright red pixel poppies and yellow pixel flowers. Cheerful midday blue sky with Minecraft's flat rectangular white clouds across top third. A classic squat dark oak tree trunk with cubic green canopy on the far right, rolling terraced grass-block hills with small cubic oaks and a birch on the far left. The middle is green meadow with a small blue river and soft distant hills. Extremely recognizable authentic low-res default 16 by 16 pixel textures on strictly cubic grass blocks with dirt sides, oak foliage, birch trunks and sand and flowers. A normal actual game screenshot in a new world, NOT a painting or illustration. No shaders, plain vanilla Minecraft lighting. Bright day with balanced saturated colors. ABSOLUTELY NO text, UI, overlays, logo, watermark, GUI, HUD, menu, cursor, inventory or crosshair. No characters, animals, people, hands or objects held up to camera. Intended as the scene behind a user's live preview of their server plugin interface.
