# Type and motion lab

Open `site/lab/index.html` from a local server at the repository root (it reads `../public/` and `../../ghast/dist/fonts/`), e.g. `npx serve .` then `/site/lab/`.

- **Headline faces** (all SIL Open Font License, from Google Fonts, in `fonts/`): Geist (now), Bricolage Grotesque, Funnel Display, Schibsted Grotesk, Familjen Grotesk. **Statement faces:** Instrument Serif, Fraunces (soft), Young Serif, Gloock.
- **Motion, all CSS or a few lines of script, all off under reduced motion:**
  1. Hero: the stone rises into the type as you scroll (CSS scroll-driven animation); a hand-drawn ghost draws itself, blinks, and lifts on hover; a file-name chip follows the pointer near it.
  2. The why, typed: the island types a real reason from the example project, then the block lands in the grid with a spring.
  3. A direction, fanned: three versions spread apart on hover, like prints on a desk.
  4. Manifesto: each word fills in as it scrolls through the middle of the screen.
  5. The big soft button: a photograph opens in a circle from where the pointer is, and the button leans toward it.
  6. How it works: steps swap the real app picture with a View Transition.
  7. A real number counts up once (the example project's captures).

`more.html` has the rest: the lettered definition with a blank, search that types a real reason and finds the capture, a marquee of real reasons, the Directions accordion that swaps the picture, the film in a lightbox, and the theme picker with the type line. See `site/COOKBOOK.md` for every element taken apart.

Pick a headline face, a statement face and the motions to keep; they then go into `site/` and the app's tokens.

## `home.html`: one cohesive home page from the best of each
Under one system (two faces, one flat accent, greys, hairlines, two radii, one shadow, short springy motion): Sublime's object under the type, manifesto and soft button; Are.na's definition with a blank, search demo and quiet column; Bluesky's real interface fragments and developer panel; Raindrop's accordion; Figma's flat, confident green band. Light and dark, reduced motion respected.

The home page's system and the interactions that worked are now on the real site (`site/`, December 2026); this folder stays as the place to try the next thing.
