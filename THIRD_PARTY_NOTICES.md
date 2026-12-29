# Third-party notices

LifeSim's own code is licensed under Apache-2.0 (see `LICENSE` and `NOTICE`); the modding examples in `examples/` and mod templates in `templates/` are MIT.

LifeSim bundles or builds with:

| Component | License | Notes |
|---|---|---|
| [MakeHuman base mesh](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj) | [CC0 1.0 Universal](licenses/makehuman/LICENSE.txt) | Full-body base mesh, low-poly eyes, default skeleton/weights, and macro/facial/expression morph targets. Data Collection AB, Joel Palmius and Jonas Hauquier. |
| Atkinson Hyperlegible (via `@fontsource/atkinson-hyperlegible`) | SIL Open Font License 1.1 | UI typeface, bundled in the web build. Font by the Braille Institute. |
| Literata (via `@fontsource-variable/literata`) | SIL Open Font License 1.1 | Story typeface, bundled in the web build. Font by TypeTogether for Google. |
| Three.js | MIT | WebGL renderer and examples. See the license below. |
| Svelte, Vite, Vitest, TypeScript, Prettier, tsx | MIT / Apache-2.0 | Build and test tooling. |
| Playwright, svelte-check | Apache-2.0 / MIT | Browser tests and Svelte type checks; not shipped. |
| Tauri and its Rust crates (desktop app only) | MIT / Apache-2.0, plus Unicode-3.0, Zlib, BSD-3-Clause, ISC | The native window and its webview bindings. `npm run licenses` lists and checks all of them. |
| cssparser, selectors, dtoa-short, option-ext (desktop app only) | MPL-2.0 | Compiled unmodified into the desktop binary; sources on crates.io. File-level copyleft, no effect on our code. |
| webpki-roots (desktop app only) | CDLA-Permissive-2.0 ([text](https://cdla.dev/permissive-2-0/)) | Mozilla's list of trusted certificate authorities, used when phone access relays AI requests to an HTTPS endpoint. |
| uqr | MIT | QR codes for phone pairing. |
| `@pixiv/three-vrm` | MIT | Loads VRM characters you import. By pixiv Inc. |
| chess.js | BSD-2-Clause | See below. |
| lightningcss | MPL-2.0 | Build-time CSS tool used by Vite; not shipped in the game. |

The web build includes the project license in `licenses/lifesim.txt`. Vite collects the bundled dependencies’ licenses, including both fonts’ original copyrights and OFL texts, in `licenses/dependencies.md` under `apps/web/dist/`. Keep this directory with the web assets when redistributing them. The two Fontsource packages retain their own licenses.

The optional illustrated city pack, user-supplied reference images, and model weights are outside this source release. LifeSim comes with no picture model; the licences of those its setup suggests are listed in `docs/AI-SETUP.md`. Check the applicable permissions separately before distributing any of those materials or a native binary.

The Studio's harbor backdrop (`apps/web/src/lib/scene2d/harbor.webp`) was made for LifeSim with FLUX.2 [klein] 4B, an Apache-2.0 model by Black Forest Labs; `docs/STUDIO.md` says how. The other pictures in this repository are LifeSim's own icons and screenshots, and everything in the world is drawn by the game's own code.

The café checkers rules implementation, board layout, checker styling and dialogue are original LifeSim contributions under the repository license (Apache-2.0). The board uses text symbols rendered by the player's installed fonts.

Chess move generation uses chess.js 1.4.0 by Jeff Hlywa under BSD-2-Clause. The web distribution includes its license in the bundled dependency notices. The LifeSim opponent, board controls and harbour set are original contributions. [chess.js source and license](https://github.com/jhlywa/chess.js)

## Three.js

```text
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
