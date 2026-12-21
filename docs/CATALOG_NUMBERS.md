# MATHINIK v2 — Frozen Numeric Catalog & Balance Tables (v2.4)

Single numeric source of truth for Pass 1A, Pass 1C, Pass 1D, and Pass 3D. Every stat, passive, status, Sigil, Covenant, Edict, Relic, and scaling curve here is locked; tune only the Enemy Curve multipliers if `npm run sim:balance` falls outside target turn windows (`>= 5` Regular, `20–50` Milestone).

---

## 1. Math Difficulty Bounds (Pass 1A)

Difficulty scales **math complexity and Runic Gold only** (`1.0×` enemy stats across all 4 tiers).

### Overworld (Compact Digits, Longer Chained Mental Steps)

| Difficulty | RG Mult | Ops Pool | Operand Range | Chain Length | Special Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| EASY | `0.75×` | `ADD`, `SUB`, `MUL` | 2–9 (add/sub up to 14) | 2 terms | Strictly positive intermediates & results; Heresy 8% (3-term compact chain) |
| MEDIUM | `1.00×` | `ADD`, `SUB`, `MUL`, `DIV` | 2–15 (`MUL` factors 2–9, exact `DIV` quotients 2–12) | 2–3 terms | Mixed `a + b - c` (`a + b >= c`), `a × b + c` |
| HARD | `1.30×` | `ADD`, `SUB`, `MUL`, `DIV`, `MOD`, `HARD_CHAIN_ADD`, `HARD_CHAIN_SUB` | 3–19 (`MUL` factors 2–12, `MOD` div 3–9) | 3 terms | Multi-step short calcs (e.g., `7 × 4 + 9`, `14 + 13 - 9`, `18 + 7 + 12`) |
| NIGHTMARE | `1.60×` | All Overworld ops + 4-term compact chains | 3–24 (`MUL` factors 3–12, `MOD` div 4–13) | 3–4 terms | Rapid chained mental ops (e.g., `6 × 7 - 9 + 14`, `19 + 8 - 11 + 15`); never giant 3-digit slogs |

*(Heresy upgrades effective chain length by +1 compact term and grants `+5s`. `Trial of Chains` adds +1 compact term; `Fractured Scales` generates exact terminating `/2`, `/4`, `/5`, or tenths with `+10s` once; `Ciphered Ledger` rolls 20% missing-number `?` algebra with strictly positive integer solutions.)*

### Nethercore (Unsigned Bitwise, Binary & Hex)

| Difficulty | RG Mult | Bit Width | Ops Pool | Special Notes |
| :--- | :--- | :--- | :--- | :--- |
| EASY | `0.75×` | `4-BIT` (`0x2–0xE`) | `BIN2DEC`, `DEC2BIN`, `BIT_AND`, `BIT_OR`, `BIT_XOR`, 1-digit `HEX2DEC` | Nibble-clean `4-BIT` values; Heresy 8% |
| MEDIUM | `1.00×` | `4-BIT` + `0x10–0xFF` | All Easy + `BIT_NOT` (`~a & 0xF`), `BIT_SHIFT` (`<<`/`>>` masked), 2-digit `HEX2DEC`, `MOD` | Explicit `4-BIT`/`HEX`/`DEC` tags |
| HARD | `1.30×` | `8-BIT` (`0x12–0xFE`) | `8-BIT` `BIN2DEC`/`DEC2BIN`, `HEX2BIN`/`BIN2HEX`, `8-BIT` `AND`/`OR`/`XOR`/`NOT`/`SHIFT`, `MOD` | Nibble-grouped (`1011 0101`) unless `Runic Veil` active |
| NIGHTMARE | `1.60×` | `8-BIT` (`0x12–0xFE`) | All Hard + `COMPOUND_LOGIC` (2-op masked bitwise chains like `(A & B) ^ C`), full `0x10–0xFF` conversions | `Deep Congruence` forces double-digit composite moduli across all tiers |

---

## 2. All 15 Playable Classes (Pass 1D)

### 10 Base Classes (Free Starters — 1 Weapon, 1 Damage Type, Higher PEN)

| # | ID & Name | Weapon | Dmg | HP / ATK / SPD | DEF / RES / PEN | Signature Passive |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `vagrant_bladesman` — **Vagrant Bladesman** | Sword | PHYS | 105 / 22 / 108 | 10 / 8 / 12 | **Momentum Edge:** Clean solves grant +1 Momentum (max 5: +2 ATK, +3 SPD/stack; persists all battle, drops 2 stacks on Whiff/Backlash). Crits delay enemy +15 Tempo. |
| 2 | `flagellant_reaver` — **Flagellant Reaver** | 2H Axe | PHYS | 118 / 26 / 96 | 12 / 8 / 12 | **Bloodied Ferocity:** +30% additive DMG while `<= 35%` HP. Crits shred 10 enemy Shield before damage lands. |
| 3 | `bastion_warden` — **Bastion Warden** | Greatsword | PHYS | 135 / 25 / 90 | 18 / 12 / 10 | **Iron Bulwark:** Clean solves grant +5 Shield. Crits prime *Bulwark*, halving the next incoming hit and awarding 50% of its post-mitigation damage (minimum +1, consumed even on 1-damage hits) as Shield *after* the triggering hit resolves. |
| 4 | `aether_lancer` — **Aether Lancer** | Spear | MAGIC | 104 / 22 / 106 | 8 / 12 / 12 | **Runic Intercept:** +25% additive DMG vs enemies acting next on the Timeline or charging an Ultimate. Crits inflict `Weak` (3 turns). |
| 5 | `runefist_ascetic` — **Runefist Ascetic** | **Gauntlets** | MAGIC | 110 / 21 / 110 | 12 / 12 / 10 | **Pressure Points:** Clean solves inflict `Vulnerable` (3 turns). While Shielded, take -5 flat damage per hit (capped at -5 total across Champion/Pinnacle multi-hit Ultimates). |
| 6 | `cinder_apostate` — **Cinder Apostate** | Wand | MAGIC | 94 / 25 / 108 | 6 / 14 / 12 | **Kindled Formula:** Clean solves apply 1 stack of `Blaze`. Crits deal +25% additive DMG vs enemies with `Blaze`. |
| 7 | `sanguine_scribe` — **Sanguine Scribe** | Tome | MAGIC | 106 / 19 / 102 | 8 / 14 / 10 | **Vitality Ledger:** Clean solves heal +6 HP. Crits heal +12 HP and cleanse 1 debuff. |
| 8 | `gallows_marksman` — **Gallows Marksman** | Bow | PHYS | 96 / 24 / 106 | 8 / 8 / 14 | **Siege Volley:** +25% additive DMG vs Milestones or Shielded foes; strips 8 Shield on hit. |
| 9 | `nightblade_calculist` — **Nightblade Calculist** | Throwing Daggers | PHYS | 90 / 23 / 116 | 6 / 8 / 12 | **Split-Second Tempo:** +3% wider Crit window (`0.67` `remainingRatio`) and +15% extra Tempo advance on Crits (total +45%). |
| 10 | `blight_astrologer` — **Blight Astrologer** | Astral Orb | MAGIC | 98 / 23 / 104 | 6 / 14 / 12 | **Septic Alignment:** Clean solves apply 1 stack of `Blight`. Crits detonate 50% of remaining `Blight` damage immediately (capped at `2.5×` player `ATK`) and refresh duration to 3 turns. |

### 5 Shop Hybrids (Runic Gold — 2 Weapons `AABB` max-2-in-a-row, 2 Damage Types)

| # | ID & Name | Cost | Weapons | Dmg Types | HP / ATK / SPD | DEF / RES / PEN | Signature Passive |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 11 | `spellblade_heretic` — **Spellblade Heretic** | 350 RG | Sword + Tome | PHYS + MAGIC | 106 / 22 / 106 | 10 / 10 / 8 | **Stance Synthesis:** Switching weapons grants +15% additive DMG on that strike plus +4 Shield (Sword -> Tome) or +4 HP heal (Tome -> Sword). |
| 12 | `gilded_cutthroat` — **Gilded Cutthroat** | 600 RG | Throwing Daggers + Wand | PHYS + MAGIC | 96 / 24 / 112 | 8 / 10 / 8 | **Equilibrium Flow:** Switching weapons grants +10% Tempo advance; Crits apply 1 `Bleed` (Daggers) or 1 `Blaze` (Wand). |
| 13 | `bloodforged_ravager` — **Bloodforged Ravager** | 900 RG | 2H Axe + **Gauntlets** | PHYS + TRUE (Crit) | 122 / 25 / 98 | 14 / 12 / 6 | **Tempered Marrow:** Clean solves grant +2 DEF & +2 RES for the battle (cap +24). Crits convert 100% of strike damage to `TRUE` (0 PEN) and inflict `Slow` (3 turns). |
| 14 | `vengeful_justiciar` — **Vengeful Justiciar** | 1,200 RG | Greatsword + Bow | PHYS + TRUE (Reflect/Crit) | 128 / 24 / 100 | 14 / 12 / 6 | **Blood Retribution:** Surviving any enemy hit reflects 30% of post-mitigation damage taken as `TRUE` (never on lethal or Player Backlash). Crits convert 100% of strike damage to `TRUE` (0 PEN). |
| 15 | `void_architect` — **Void Architect** | 1,500 RG | Spear + Astral Orb | MAGIC + TRUE (3rd solve) | 102 / 23 / 106 | 10 / 12 / 6 | **Axiom Collapse:** Clean solves charge 1 orbiting brass triangle (max 3; persists through Whiff, resets on Backlash). 3rd clean solve snaps all triangles, converting 100% of that strike to `TRUE` (0 PEN) and inflicting `Sunder` (3 turns). Crits refund +15% Tempo. |

---

## 3. 25 Statuses, `DOT_TICK` 6-Fusion Priority & 6 Crit Buffs (Pass 1C)

### 4 Base DoTs (3 turns, refresh on re-apply, cap `3` / `5` with Covenant)
- **Player -> Enemy:** `2%` enemy max HP/stack (`3.5%` with Covenant, capped at `3.0×` player `ATK`): `Blaze` (`MAGIC`, `1.75×` damage vs Shield), `Bleed` (`PHYS`), `Poison` (`MAGIC`), `Blight` (`TRUE`).
- **Enemy -> Player:** Flat intent value per stack respecting Shield/DEF/RES/True.

### 6 DoT Fusions (Executed Strictly at `DOT_TICK` in Fixed Priority Order; Consumes 1 Stack of Each Primer)

| Priority | Fusion | Primers | Immediate / Ongoing Effect (Player -> Enemy / Enemy -> Player) |
| :--- | :--- | :--- | :--- |
| 1 | `Hellfire` | `Blaze` + `Blight` | Shreds **50%** of target's current Shield + `8%` enemy max HP `TRUE` burst (cap `3.5×` ATK) / flat `18` `TRUE` vs Player. |
| 2 | `Plagueburst` | `Poison` + `Blight` | Applies `Plagueburst` DoT (`4%` max HP `TRUE`/turn, 2 turns, cap `3.0×` ATK; flat `10` vs Player) + 1-turn `Stun` (respects 3-turn player Hard CC cooldown). |
| 3 | `Cauterize` | `Blaze` + `Bleed` | `6%` enemy max HP `TRUE` burst (cap `3.0×` ATK; flat `14` vs Player) + 2 stacks of `Sunder` (3 turns). |
| 4 | `Brimstone` | `Blaze` + `Poison` | `6%` enemy max HP `MAGIC` burst (cap `3.0×` ATK; flat `14` vs Player) + `+20` Tempo delay. |
| 5 | `Gangrene` | `Bleed` + `Blight` | Freezes Guard recovery for 3 turns + `-10 DEF` & `-10 RES` (cleanly unfreezes and restores on expiry). |
| 6 | `Venomblood` | `Bleed` + `Poison` | Applies `Venomblood` DoT (`3.5%` max HP hybrid `PHYS`/`MAG` split 50/50, 3 turns, cap `3.0×` ATK; flat `9` vs Player) + `-15%` SPD drag while active. |

### 3 Hard CC + 6 Debuffs + 6 Crit Buffs
- **Hard CC (3-turn unified player Hard CC cooldown):** `Stun` (1-turn skip), `Slumber` (1-turn skip, woken only by DoT ticks), `Torpor` (`Stun` + `Slumber`: 1-turn unbreakable skip + `+30` Tempo delay + purges target Shield & Buffs + incoming strikes auto-Crit).
- **6 Debuffs (3 turns, cap 3 stacks, refresh on re-apply):** `Branded` (`-15%` DEF/RES per stack), `Slow` (`-15` SPD/stack), `Weak` (`-15%` ATK/stack), `Sunder` (`-15` DEF/RES per stack, cleanly restored on decay), `Vulnerable` (`+15%` dmg taken/stack), `Grievous` (Enemies: `100%` heal block + `SIPHON_HP` inverted into `50%` attempted heal as `TRUE` self-damage; Player: `50%` heal reduction).
- **6 Crit Buffs (5 turns, non-stacking refresh, roll all-or-nothing pre-hit on Crit at `50% - 5% * (owned - 1)`):** `Aegis` (`-15%` incoming dmg + `+10` Shield on proc), `Haste` (`+25` SPD), `Empower` (`+25%` additive DMG), `Fortify` (`+20` DEF), `Ward` (`+20` RES), `Pierce` (`+20` PEN).

---

## 4. 12 Universal 3-Piece `[COVENANT]` Sets (36 Cards) (Pass 1D)

Each Covenant has 3 unique `[COVENANT]` pieces (Common / Uncommon / Rare; max 1 copy each). Collecting all 3 activates the 3-Piece Covenant Bonus immediately.

| Covenant | Piece 1 (Common) | Piece 2 (Uncommon) | Piece 3 (Rare) | 3-Piece Covenant Bonus |
| :--- | :--- | :--- | :--- | :--- |
| **Lantern** | +10 Battle-Start Shield | +6 Shield on Crit | +15% Shield gained from all sources | While Shielded, gain +15% additive DMG and cleanse 1 debuff whenever Shield absorbs a full hit. |
| **Quicksilver** | +8 SPD | +1 Agility on Crit | +5% Dodge cap & +10 Tempo delay on Dodge | Dodging grants +15% Tempo advance and your next solve deals +25% additive DMG. |
| **Leech** | +5% Lifesteal on clean solves | +12 Max HP & heal +6 on wave clear | +8% Lifesteal on Crits | Overhealing converts 100% into Shield (up to Shield cap). |
| **Axiom** | +4 ATK | +10% Crit additive DMG | +8 PEN | Every 3rd consecutive clean solve deals +30% additive DMG and cracks +25 bonus Guard. |
| **Crucible** | +8 DEF & +8 RES | Take -10% damage below 50% HP | +18 Max HP | Once per battle at `<= 40%` HP, gain +25% Max HP as Shield and +20% additive DMG for 3 turns. |
| **Eclipse** | +15% additive DMG vs Debuffed foes | Crits apply 1 stack of `Branded` | +12% additive DMG on Heresy equations | Heresy solves automatically apply `Weak` + `Vulnerable` (3 turns). |
| **Grimoire** | +1 Max Reroll charge & +1 charge now | +1 Max Skip charge & +1 charge now | Reroll & Skip refill **1 charge every 3 battles** | Using Reroll grants +20% additive DMG on that solve; manual Skip counts as a Crit solve. |
| **Inferno** | +35% chance on solve to apply `Blaze` | +20% `Blaze` & Fire-fusion damage | Crits guarantee 1 stack of `Blaze` | `Blaze` cap rises to 5 stacks (`3.5%` HP/stack); `Blaze` shreds `2.25×` vs Shields. |
| **Flayer** | +35% chance on solve to apply `Bleed` | +20% `Bleed` & Bleed-fusion damage | Crits guarantee 1 stack of `Bleed` | `Bleed` cap rises to 5 stacks (`3.5%` HP/stack); enemies with `Bleed` take +15% physical/true damage. |
| **Apothecary** | +35% chance on solve to apply `Poison` | +20% `Poison` & Poison-fusion damage | Crits guarantee 1 stack of `Poison` | `Poison` cap rises to 5 stacks (`3.5%` HP/stack); `Poison` ticks also inflict 1 stack of `Weak` (2 turns). |
| **Plaguebearer** | +35% chance on solve to apply `Blight` | +20% `Blight` & Blight-fusion damage | Crits guarantee 1 stack of `Blight` | `Blight` cap rises to 5 stacks (`3.5%` HP/stack); `Blight` ticks reduce enemy Guard by 12. |
| **Hourglass** | +30% chance on Crit to apply `Slow` | +10 Tempo delay on Crits | +25% chance on Heresy to apply `Stun` | `Slow` enemies take +20% additive DMG; breaking Guard or triggering `Torpor` grants +25% Tempo advance. |

---

## 5. 42 `[LONE]` Sigils & Rarity Weights (Pass 1D)

Regular-wave Draft Rarity Weights: `52%` Common / `28%` Uncommon / `14%` Rare / `6%` Epic (R5/15/25 = 3 Epics; R10/20/30 = 3 Legendaries).

### 30 Non-Legendary `[LONE]` Sigils (Max 3 stacks unless marked `[Unique]` or `[Max 2]`)
- **Common (10):** `Iron Edge` (+5 ATK), `Stoneplate` (+10 DEF), `Runewoven Cloak` (+10 RES), `Whetstone` (+8 PEN), `Vigor Draught` (+18 Max HP & heal 18), `Swift Boots` (+10 SPD), `Tattered Buckler` (+14 Battle-Start Shield), `Spurred Step` (+2 Battle-Start Agility), `Scholar's Quill` (+1 Reroll charge now & refill 1 every 4 battles `[Unique]`), `Heretic's Step` (+1 Skip charge now & refill 1 every 4 battles `[Unique]`).
- **Uncommon (9):** `Twin Temper` (+4 ATK & +6 PEN), `Wardens' Oath` (+8 DEF & +8 RES), `Silver Reflex` (Dodge heals +8 HP), `Phantom Stride` (Dodge advances Tempo +12%), `Hexed Ink` (30% solve chance to apply `Vulnerable`), `Chilling Sigil` (30% solve chance to apply `Weak`), `Rusted Spike` (30% solve chance to apply `Sunder`), `Bitter Bile` (35% solve chance to apply `Grievous`), `Fate Weaver` (+1 permanent Redraw per draft [`2 -> 3`] `[Unique]`).
- **Rare (7):**
  - 6 Crit Buff Boons (`[Unique]`): `Boon of Aegis`, `Boon of Haste`, `Boon of Empower`, `Boon of Fortify`, `Boon of Ward`, `Boon of Pierce` (each unlocks its corresponding Crit-triggered buff in the all-or-nothing Crit roll pool).
  - `Lullaby of Iron` (`[Unique]`): 25% chance on Crit to apply `Slumber` (1 turn).
- **Epic (4):**
  - `Last Rites` (`[Max 2]`): Stack 1 — once per run, survive lethal damage at `20%` HP with full-sequence Golden Invulnerability. Stack 2 (offered in Epic drafts once Stack 1 is owned) — upgrades revive threshold to `40%` HP.
  - `Bloodrush` (`[Unique]`): Gain +1% additive DMG per 2% missing HP (up to +40%).
  - `Cinder Vessel` (`[Unique]`): Store 15% of all damage taken (pre-shield) and discharge it as bonus `MAGIC` damage on your next Crit.
  - `Breaker's Maul` (`[Max 2]`): +20 Guard crack on Crits vs Milestones; +18% additive DMG vs Regular enemies (dual utility).

### 12 Wired Legendary `[LONE]` Sigils (`[Unique]`, Offered at R10 / R20 / R30)
1. **Axiom Sight:** +4% wider Crit window (`0.66` base) and +15% Crit additive DMG.
2. **Crimson Rupture:** All DoT ticks can Crit for `1.35×` damage (30% chance) and fusions deal +25% damage.
3. **Chain Shatter:** Breaking Guard deals `12%` boss max HP as `TRUE` damage (cap `4×` ATK) and extends `Stagger` damage bonus +20%.
4. **Forbidden Proof:** Heresy chance rises +10%, and Heresy equations have a 30% chance to escalate into `Arch-Heresy` (`2.0×`).
5. **Iron Scrutiny:** +20 DEF, +20 RES, and +20% Max HP.
6. **Asymptote:** Raises `comboMult` cap from `0.60` (`1.60×`) to `0.90` (`1.90×`) and protects Combo from halving on `Whiff`.
7. **Omni-Grimoire:** +1 max Reroll, +1 max Skip, and refills **both** every 2 battles.
8. **Cataclysmic Seal:** Whenever a DoT Fusion detonates, gain +15% Tempo advance and +12 Shield.
9. **Aegis of the Martyr:** Grants 1-hit Golden Invulnerability Ward at battle start and every 5th player turn.
10. **Ascendant Heresy:** Every Heresy or Arch-Heresy solve grants +20% Tempo advance and heals 10% missing HP.
11. **Master's Cadence:** Raises the consecutive-turn speed soft cap from `2` to `3` and grants +15 SPD.
12. **Sanctum of Gold:** Grants 1-hit Golden Invulnerability Ward on every 5th consecutive clean solve.

---

## 6. All 15 Edicts (Pass 1A / 1C / 1D)

Each active Edict adds `+10%` Runic Gold multiplier (stacking additively: `1 + 0.10 * edicts`).

| Scope | Name | Positive Upside | Negative Challenge |
| :--- | :--- | :--- | :--- |
| GENERAL | `Vigil of the Sleepless` | +20% additive DMG on all clean solves | 0 HP healed between rounds |
| GENERAL | `Trial of Chains` | +12% Tempo advance on chained solves | +1 extra chained operand / compound bitwise op |
| GENERAL | `Heretic's Brand` | +25% Crit additive DMG | Backlash deals +50% recoil and shatters your Shield first |
| GENERAL | `Edict of Titans` | Breaking Guard deals 10% boss max HP `TRUE` burst (cap `3×` ATK) | Milestones gain +25% HP & +2 Guard stacks |
| GENERAL | `Blood Tithe` | +30% Runic Gold & +15% Crit additive DMG | -20% Max HP |
| OVERWORLD | `Fractured Scales` | +15% additive DMG on decimal solves | Terminating decimal equations (`+10s` added once) |
| OVERWORLD | `Iron Inquisitor` | +35% Crit additive DMG | Crit window tightens `30% -> 18%` elapsed (`0.82` `remainingRatio`) |
| OVERWORLD | `Measured Tempo` | +20% additive DMG on Normal solves | Crits flatten `solveMult -> 1.0×` (preserving `heresyMult` & Crit hooks) |
| OVERWORLD | `Ciphered Ledger` | +20% additive DMG on missing-number solves | 20% equations spawn as `?` algebra |
| OVERWORLD | `Fleet Footwork` | Start **every** battle with 10 Agility pips | -35% Healing & Shield gained |
| NETHERCORE | `Runic Veil` | +20% additive DMG on all solves | Hides both nibble spacing AND bit-width/base badge |
| NETHERCORE | `Soul Bleed` | +15 bonus `TRUE` damage on every clean solve | Lose `4%` Max HP at the start of each player turn (clamped at 1 HP, never lethal) |
| NETHERCORE | `Deep Congruence` | +25% additive DMG on `MOD` solves | Enables double-digit composite moduli across all difficulties |
| NETHERCORE | `Fading Ink` | Solving in `<= 4.0s` grants +25% additive DMG | `4.0s` idle clears input box (shown via ember fuse) |
| NETHERCORE | `Sundered Ward` | +15 PEN on all attacks | Enemy attacks treat your DEF/RES as `0.8×` |

---

## 7. All 6 Major Relics (Pass 1D / 2C)

R10 & R20 Champions drop their Relic immediately on defeat. R30 Pinnacle Relics trigger ONLY upon choosing **Keep Running** into Endless Chase. Owned Relics in Endless R31+ award **`+100` Runic Gold** instead.

| Realm | Milestone | Name | Exact Mechanical Effect |
| :--- | :--- | :--- | :--- |
| OVERWORLD | R10 Champion | `Iron Pendulum` | Every 3rd clean solve grants +20% Tempo advance and +10 Shield. |
| OVERWORLD | R20 Champion | `Quicksilver Spur` | Raises Dodge cap `55% -> 65%` and grants +1 Agility at the start of every player turn. |
| OVERWORLD | R30 Pinnacle (Endless) | `Crown of Stolen Hours` | Once per battle, surviving to `<= 25%` HP grants an immediate free bonus turn (bypasses 2-turn soft cap) + 25% HP heal. |
| NETHERCORE | R10 Champion | `Voltaic Censer` | Every 2nd clean solve discharges `Math.round(18 + player.atk * 0.4)` bonus `TRUE` damage. |
| NETHERCORE | R20 Champion | `Automaton's Heart` | Gain +15 DEF, +15 RES, and +15% Max HP as Shield at battle start. |
| NETHERCORE | R30 Pinnacle (Endless) | `Oracle's Halting Seal` | Once per battle, your first Wrong answer or Timeout is completely negated into a **free instant Reroll with a fresh problem and full clock**, firing dedicated gold-violet rewind VFX + arcane chime SFX + `"HALTING SEAL"` callout. |

---

## 8. Canonical Enemy Scaling Curves & Economy (Pass 1D -> Pass 3D)

Target pacing verified by `npm run sim:balance`: **Regulars `>= 5` turns**, **Titans `20–30` turns**, **Champions `28–42` turns**, **Pinnacles `38–50` turns**.

| Rank | Round `r` | Base HP Formula | Base ATK Formula | Base DEF / RES | Base SPD | Guard Stacks |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Regular | 1–29 | `Math.round(145 + r * 26 + r * r * 1.15)` | `Math.round(14 + r * 1.25)` | `Math.round(6 + r * 1.35)` | `80–106` (archetype) | `0` (None) |
| Titan | 5, 15, 25 | `Math.round((260 + r * 44 + r * r * 1.65) * 1.55)` | `Math.round(18 + r * 1.45)` | `Math.round(12 + r * 1.55)` | `82–96` | `3 / 4 / 4` |
| Champion | 10, 20 | `Math.round((320 + r * 54 + r * r * 1.95) * 1.90)` | `Math.round(21 + r * 1.55)` | `Math.round(16 + r * 1.65)` | `86–100` | `6 / 8` |
| Pinnacle | 30 | `Math.round(4400)` | `Math.round(68)` | `Math.round(62)` | `102` | `10` |

- **Endless R31+ Sawtooth (`cycle = Math.floor((r - 1) / 30)`, `subRound = ((r - 1) % 30) + 1`):** Anchor R31 non-Pinnacle baseline at `70%` of R30 Regular equivalent (~`1,360` HP, ~`36` ATK, ~`34` DEF/RES), scaling smoothly across `subRound` 1–30 and compounding `× (1.35 ^ (cycle - 1))` HP, `× (1.22 ^ (cycle - 1))` ATK, and `× (1.08 ^ (cycle - 1))` SPD per full 30-round cycle.
- **Runic Gold Payouts:** `+8` (R1–10) / `+12` (R11–20) / `+16` (R21–30) + `+40` Titan / `+80` Champion / `+150` Pinnacle, multiplied by `diffMult * (1 + 0.10 * edictCount + (hasBloodTithe ? 0.30 : 0))`.
- **Round-Clear Heal:** `25%` missing HP (Regular), `60%` (Titan), `85%` (Champion), `100%` (Pinnacle); `0` under `Vigil of the Sleepless`.