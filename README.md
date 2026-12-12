# Empty Knight

A high-fidelity, atmospheric 2D action-adventure platformer inspired by *Hollow Knight*, built with **HTML5 Canvas**, **vanilla JavaScript (ES modules)**, and **Vite**. No game engine, no runtime dependencies.

---

## 🎮 Controls

| Action | Keyboard | Mouse |
| --- | --- | --- |
| **Walk Left / Right** | `A` / `D` or `←` / `→` | – |
| **Aim Up** | `W` or `↑` | – |
| **Aim Down / Rest on Bench** | `S` or `↓` | – |
| **Jump / Wall Jump / Double Jump** | `Space` or `C` | – |
| **Dash (Mothwing Cloak)** | `Shift` or `X` | `Right Click` |
| **Nail Slash** | `Z` or `J` | `Left Click` |
| **Cast Spell** | `Q` | – |
| **Focus / Heal** (hold while standing still) | `F` | – |
| **Read Lore Tablets / Close Dialogue** | `E` or `Space` | – |
| **Pause** | `Esc` or `Enter` | – |
| **Mute** | Mute button (top-right) | Click |

---

## ✨ Spells

Spells cost **33 Soul**. You gain Soul by striking enemies with the Nail.

| Spell | How to cast | Effect |
| --- | --- | --- |
| **Vengeful Spirit** | `Q` | High-speed horizontal spirit projectile. |
| **Desolate Dive** | `Q` while airborne and holding `S` / `↓` | Rapid downward slam with a shockwave on landing. |
| **Howling Wraiths** | `Q` while holding `W` / `↑` | Upward burst of spirit energy. |

**Focus** (`F`, hold still) channels Soul to restore one mask for 33 Soul.

---

## 🗺️ The Journey

1. **Dirtmouth** — the fading town. Rest on the bench to heal and set your checkpoint, read the lore tablet, then drop down the well.
2. **Forgotten Crossroads** — a sprawling cavern patrolled by Crawlids and Vengeflies, with spike traps, geo rocks, and wall-jump shafts.
3. **False Knight's Arena** — the boss sleeps until you approach. At half health he enrages: faster movement, leaping slams, and twin shockwaves. Defeat him to claim the **Monarch Wings** (double jump).

Progress is saved to `localStorage` whenever you rest at a bench. The main menu offers **Continue**, **New Game**, and a two-step **Erase Save** confirmation.

---

## ⚙️ Mechanics

- Sub-stepped AABB tile collision (no tunnelling at any speed), coyote time, jump buffering, variable jump height
- Wall cling and wall jump, dash with landing refresh, pogo recoil off enemies
- Spike traps return you to the last safe ground rather than killing you
- Hurt knockback lock, invulnerability frames, hit-freeze and screen shake
- Per-room lighting: ambient tint, light carving, vignette, and drifting spore particles
- Pre-rendered tile layers, parallax backgrounds, dt-independent camera smoothing with look-ahead
- Room transitions with fade, area title cards, and contextual interaction prompts
- Procedural Web Audio sound effects and ambient music (no audio files)

---

## ⚡ Secret Cheat Code

Type **`godmod`** during gameplay to toggle **God Mode**:

- Invulnerability to enemies and spike traps
- Unlimited Soul
- 5× Nail damage

---

## 🛠️ Setup & Development

```bash
npm install     # install Vite
npm run dev     # dev server at http://localhost:3000
npm run build   # production bundle in dist/
npm run preview # serve the production bundle
npm test        # headless smoke test (no browser needed)
```

`npm test` runs `tests/smoke.mjs`, a dependency-free Node script that exercises level geometry, collision physics, player movement, enemy AI, particles, and save/load. It stubs the DOM and `localStorage`, so it works in plain Node.

---

## 📁 Project Structure

```
index.html            markup, menus, controls reference
src/main.js           entry point
src/style.css         menu and page styling
src/game/
  Game.js             main loop, room loading, combat resolution, state machine
  Level.js            room definitions (tiles, gates, interactables, enemies)
  Physics.js          tile collision, hazards, map clamping
  Player.js           movement, abilities, damage, spells
  Enemies.js          Crawlid, Vengefly, False Knight
  Particles.js        particles, spores, spell effects
  Camera.js           follow, look-ahead, shake
  Input.js            keyboard/mouse mapping with per-frame edge latching
  UI.js               HUD, menus, prompts, area titles
  Sound.js            procedural Web Audio SFX and ambience
  Save.js             localStorage persistence
public/assets/        background and sprite art
tests/smoke.mjs       headless smoke test
```
