# Dark glass material

The material uses a single fixed WebGL canvas for the wallpaper and the optical regions beneath ordinary DOM panels. Each rounded bezel samples a displaced point in the same background field. Its normal, nearby colored light pools, panel position and reflection sample determine the edge color. Scrolling changes the panel geometry even when the animation clock is paused, so the highlights respond to the environment rather than remaining a fixed border.

This is an original screen-space approximation for the authored wallpaper, not a physically traced glass volume. It refracts that wallpaper, not arbitrary DOM text or replay contents. Text, controls and the separate recorded replay remain ordinary accessible elements. No reference code or artwork is included.

## Research

- [Apple: Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/) describes lensing, adaptation to underlying content and lighting that responds to motion.
- [MDN: backdrop-filter](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter) documents filtering behind translucent elements. Blur alone does not provide curved-edge lensing.
- [MDN: feDisplacementMap](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/feDisplacementMap) documents spatially displaced sampling. The shader implements displacement directly against the shared environment.
- [WebKit issue 245510](https://bugs.webkit.org/show_bug.cgi?id=245510) records the interoperability limitation for SVG URL filters in backdrop-filter. A shared canvas avoids depending on that path.
- [Formula 1 teams](https://www.formula1.com/en/teams) supplies team identity context. The original palette uses Ferrari red, McLaren papaya, Mercedes teal, Red Bull blue, Aston Martin green, Williams blue and Alpine pink. These are illustrative accents rather than a claim of official brand specifications.

## Motion and rendering bounds

Three broad, subdued light pools move continuously with 9/12-second traversals, versus the previous 12/16-second paths. Each color crossfades into the next over 18 seconds. The background interior is capped at 0.37 per channel to preserve text contrast; brighter reflections stay in the bezel.

The renderer targets 30 frames per second, caps canvas size at 0.9 million pixels and device scale at 1.25, uses one low-power context and draws at most 16 visible surfaces. Sustained slow frames reduce resolution progressively to half scale while preserving the material and animation clock. Flat interiors skip redundant lens calculations. Geometry is read without changing DOM layout. Hidden tabs stop scheduling frames. Pause and reduced-motion preferences freeze the scene clock while allowing repaint after scrolling or resizing. Reduced transparency disables optical regions and makes DOM surfaces opaque.

If WebGL is unavailable or its context is lost, the page uses moving team-colored CSS gradients and frosted translucent surfaces. The fallback preserves the workflow but does not simulate curved-edge refraction.

## Acceptance

Desktop and mobile browser tests compare actual rendered pixels 1.25 seconds apart, including the top bezel. A second check freezes the environment, scrolls the panel and compares the same edge relative to its new position. Additional checks cover dark-only behavior with an old light preference, contrast, narrow layouts, PNG transparency, pause persistence, reduced motion, numerical state and WebGL fallback. Screenshots and pixel metrics are attached to the validation workflow.
