# Studio artwork and resources

## Preview rendering

The preview targets the default English Java Edition 26.1.2 interface with CommandPrompter 3.4.0. Window bounds, control positions, texture crops and text metrics are taken from that client. [MC Assets](https://mcasset.cloud/26.1.2/assets/minecraft/textures/gui) provides a visual index of its GUI textures.

For custom items, the browser can [read a local resource pack](GUIDE.md#preview-a-resource-pack). It resolves item definitions and numeric variants against the imported models, textures and overlays for resource format 84.0. The built-in atlas supplies vanilla icons.

The [sample resource pack](public/studio-demo.zip) contains three original 16×16 pixel patterns and their model definitions. It references the client's default paper and diamond sword models for other values.

The build reads two Java Edition clients directly and checks their SHA-256 digests. [26.1.2](https://piston-data.mojang.com/v1/objects/4e618f09a0c649dde3fdf829df443ce0b8831e65/client.jar) supplies the interface textures and font. [26.4.1](https://piston-data.mojang.com/v1/objects/c51ee711a01fe08367403248f57ab6be85b372ac/client.jar) supplies the item icons and sign boards, because it contains every item from the earlier releases as well as the new ones. The clients and extracted resources are excluded from Git.

The converter in `scripts/prepare-assets.mjs` preserves bitmap font advances. `scripts/items.mjs` draws an icon for each item from its definition, models, textures and tints, with the client's inventory projection and lighting. Chests, beds, banners, heads and other items that the client draws in code use the box models in `scripts/entity-models.mjs`. The build stops if an item can’t be drawn. Icons are still images, so animated textures and the enchantment glint hold one frame. The server supplies player skins, resource packs, translations and configured defaults in a real play session.

To move to a newer client, update its version, object and digest in `scripts/prepare-assets.mjs`. List its new items in `fixtures/item-releases.yml`, which supplies the version labels in the item picker. The build names any that are missing. Add items that glint without being enchanted to the list in `scripts/items.mjs`.

Minecraft and its game resources belong to Mojang and Microsoft. This is an independent editor for CommandPrompter. It is not an official Minecraft product and is not approved by or associated with Mojang or Microsoft. The repository license applies to the Studio source. It does not grant rights to third-party artwork. The local interface fonts are Geist and Geist Mono, distributed by Fontsource under the SIL Open Font License.

The preset examples, schema and item catalogs in `fixtures/` come from the [CommandPrompter resources](https://github.com/CyR1en/CommandPrompter/tree/4253a44/prompt-paper/src/main/resources) at version 3.4.0, under the MIT license included here. The two YAML configuration fixtures use the same version's [configuration records and first-run examples](https://github.com/CyR1en/CommandPrompter/tree/00e17e6/prompt-paper/src/main/java/dev/cyr1en/promptpaper/config).

## Landing page

The book, spyglass and command block come from the preview atlas. The build saves them as three small PNGs so the home page can load without the full atlas.

The [island mask](src/styles/island-mask.svg) follows the terrain in the 1774 × 887 illustration. It lets the sky show through the arch and around the vines. The [foreground animation](src/island.ts) covers the right half of the illustration and takes the cube’s three face textures from it.

The [sky renderer](src/sky.ts) generates a repeating cloud texture from periodic noise. Five layers drift across the viewport at different speeds. The stars and three distant islands share the foreground’s scale so rotating a phone preserves their positions relative to the main island. When replacing the illustration, update the SVG outline, distant island cutouts and coordinates for the cube, lights and water together.

The floating island uses built-in image generation, saved as [public/island.webp](public/island.webp). Final prompt follows.

> Create a gorgeous ultra-wide 2:1 landscape digital illustration, art only, a full bleed cinematic night sky panorama for a premium Minecraft server tool landing page. No typography or UI. A spectacular, intricate, high quality voxel diorama FLOATING IN THE SKY on the RIGHT side. Minecraft-inspired 3D block art with tactile chunky cubes, pixel-art material textures, crisp edges, atmospheric depth, beautiful shader lighting and soft bloom. Original world.
>
> Composition is critical: the entire LEFT 46% is quiet very dark midnight navy blue negative space, a nearly empty night sky with just a few tiny pixel stars. On the RIGHT at x=74%, y=56% floats ONE hero island in three-quarter view from slightly above; the whole island is visible, about 39% of the width of the image. Irregular rocky tapered underside made of chunky dark stone cubes, some dangling green vines, layered lush blocky grass steps on top with small wildflowers, two lovely blocky spruce trees of different heights clustered to the right rear, a few stone ruins, a couple of warm glowing amber square lanterns on wooden posts on either side of a mossy stone platform, a luminous blue waterfall pouring over the front left edge down into the mist.
>
> The focal point is ONE oversized levitating glowing seafoam green voxel cube, hovering just above the central stepped stone platform on the island, against clear navy sky. A radiant mint-colored translucent crystal command cube with beveled pixel edges, one simple dark teal pixelated terminal prompt symbol “>_” centered on its front face. The top face is luminous pale mint, right face rich emerald green. The cube is about one quarter of the island's width. Small square motes of magic, light from the cube illuminates grass and stone from above. No other symbols, absolutely no other text. The lighting is exceptionally beautiful, a mix of cool moonlit blues, turquoise green bounce, warm lantern light. Around and behind the island are several MUCH smaller distant floating islands and layered horizontal stepped pixel cloud banks low in a deep indigo blue starry sky, soft blue atmospheric haze behind the main island on the right. Distant islands gently dissolve into blue mist. Corners and bottom fade into near-black navy. The top 12 percent should be dark sky. Nothing important near edges. Breathtaking, serene and immersive, polished art direction. Avoid busy background, avoid purple or oversaturated neon, avoid outlines or flat vector graphics. No characters, no HUD, no layout, no text except for the terminal symbol on the cube, no watermark.

## Background plates

Both landscape examples are original illustrative backdrops. The interactive controls, text and item icons are separate live elements. The scene picker also accepts the user's own PNG, JPEG or WebP for the current session.

### Sunset Lake

Built-in image generation, saved as [public/alpine.webp](public/alpine.webp). Final prompt follows.

> Create a single stunning in-game landscape screenshot, landscape 3:2 format, of an entirely original Minecraft Java Edition world with warm high-end complementary-style shaders and default pixel textures. This is a full-bleed background plate for an inventory preview, with ABSOLUTELY NO user interface or text or framing, no inventory or HUD, no player, no hand, no people or animals, no characters, no crosshair. First person view from a gently elevated grass-block lakeshore looking across a broad blue lake at sunset, at the edge of a deep alpine spruce forest. Authentic actual game-like voxel geometry, with distinctive CUBIC chunky pixel textured blocks, blocky terraced mountain ridges catching purple-blue atmospheric haze in the far distance. Beautiful stepped block silhouettes of tall dark spruce pines on the LEFT and RIGHT banks framing the image. Warm golden glowing square sun just above distant mountains at x=33%, y=23% with a few long horizontal rectangular rosy peach clouds and a cool lavender periwinkle upper sky. The sky and distant skyline take up the top third. Reflections of amber light on blue water through the middle. Close, shadowy, crisp grass cubes with recognizable little pixel flowers, square grass tufts and patches of blocky dirt at the lower corners. Middle of frame calm, shadowy, relatively empty, low contrast. Lush, rich but tasteful, cinematic, nostalgic, peaceful. All objects in the scene must be made of blocks in one consistent Minecraft-like world, tree leaves should be clusters of green cubes, water may have fine shader ripples. Screenshot, not an illustration, painting, poster or logo.

### Plains

Built-in image generation, saved as [public/plains.webp](public/plains.webp). Final prompt follows.

> Full-bleed, landscape format, one clean first-person in-game Minecraft Java Edition screenshot of a brand new simple peaceful sunny green overworld plains biome world looking over a river and oak trees. Player stands in a short grass field with a few bright red pixel poppies and yellow pixel flowers. Cheerful midday blue sky with Minecraft's flat rectangular white clouds across top third. A classic squat dark oak tree trunk with cubic green canopy on the far right, rolling terraced grass-block hills with small cubic oaks and a birch on the far left. The middle is green meadow with a small blue river and soft distant hills. Extremely recognizable authentic low-res default 16 by 16 pixel textures on strictly cubic grass blocks with dirt sides, oak foliage, birch trunks and sand and flowers. A normal actual game screenshot in a new world, NOT a painting or illustration. No shaders, plain vanilla Minecraft lighting. Bright day with balanced saturated colors. ABSOLUTELY NO text, UI, overlays, logo, watermark, GUI, HUD, menu, cursor, inventory or crosshair. No characters, animals, people, hands or objects held up to camera. Intended as the scene behind a user's live preview of their server plugin interface.
