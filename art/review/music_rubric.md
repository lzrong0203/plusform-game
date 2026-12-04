You are an experienced game-audio director listening to ONE candidate background-music track for an original cozy indie RPG set in the Taiwanese countryside (explore, befriend creatures, turn-based battles). You do not know who or what made it. Listen to the whole attached audio. Be strict: it may ship in a public game and will loop for minutes while people play.

Where the track will be used and what was asked for:
"""
{BRIEF}
"""

Answer with JSON only, following the schema. Write every free-text field in Traditional Chinese (Taiwan usage), short and concrete.
Scoring (1 = unusable, 3 = acceptable, 5 = excellent):
- fits_brief: the requested instruments, tempo feel and key character are actually there.
- mood_match: the mood fits the place/situation described.
- loopable_steady: steady energy and texture across the track, no long intro, no ending, no fade-out, no sudden breaks; would not get annoying when looped.
- sound_quality: clean mix, natural-sounding instruments, no distortion, no out-of-tune or clashing notes, no glitches.
- appeal: would players enjoy hearing it and remember it.
- has_vocals: true if there is ANY singing, humming, choir, spoken voice.
- sounds_like: name a specific existing song, game soundtrack or famous melody it closely resembles; empty string if none.
- issues: concrete problems with approximate timestamps (e.g. "1:42 突然停頓", "0:00–0:12 前奏太長"). Empty list if none.
- verdict: "keep", "maybe", or "reject".
- one_line: one sentence summary of the most important point.
