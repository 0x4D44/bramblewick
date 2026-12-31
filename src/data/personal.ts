/**
 * ============================================================================
 * BRAMBLEWICK — PERSONAL DETAILS (EDIT HERE!)
 * ============================================================================
 *
 * This is the ONLY file you need to edit to personalise Bramblewick's four
 * inside jokes before sharing the game!
 *
 * IMPORTANT: Because the repository is public, the defaults below are 100%
 * fictional, warm, family-friendly defaults with zero real names or
 * private details.
 *
 * What each entry controls in-game:
 *   1. herCup           -> 3D mesh, silhouette, colour, emblem & UI icon of
 *                          HER favourite tea mug (the one she wants back!).
 *   2. hisCup           -> 3D mesh, silhouette, colour, emblem & UI icon of
 *                          HIS mug (the wrong one he keeps handing her!).
 *                          Keep herCup and hisCup visually unmistakable in
 *                          shape, height, and colour!
 *   3. infamousDisaster -> Mentioned playfully in Kitchen banter and framed on
 *                          a tiny humorous wall plaque behind the spice shelf.
 *   4. aiCatchphrase    -> What she says whenever he pitches an "AI" solution
 *                          (appears in story beats & as her dialogue button).
 * ============================================================================
 */

export type CupSilhouette = 'stout-ceramic' | 'tall-camp-tin' | 'tulip-bone-china' | 'chunky-stoneware';
export type CupHandleStyle = 'rounded-d' | 'boxy-metal' | 'delicate-loop';
export type CupMotif = 'bumblebee' | 'crooked-rocket' | 'daisy-ring' | 'stripes-only' | 'tiny-teapot';

export interface CupPersonalSpec {
  /** Display name shown in tooltips, tea-swap prompts, and the Almanac. */
  readonly name: string;
  /** Very short label for compact touch buttons (<= 16 chars). */
  readonly shortLabel: string;
  /** Warm storybook description for her Kitchen Almanac. */
  readonly description: string;
  /** 3D procedural mesh & HUD icon parameters so the two cups are unmistakable. */
  readonly visual: {
    readonly silhouette: CupSilhouette;
    readonly handleStyle: CupHandleStyle;
    readonly motif: CupMotif;
    /** Radius in metres (typical mug: 0.040 - 0.060). */
    readonly radiusM: number;
    /** Height in metres (typical mug: 0.085 - 0.132). */
    readonly heightM: number;
    /** Main glaze colour (hex). */
    readonly primaryHex: string;
    /** Secondary stripe / accent colour (hex). */
    readonly secondaryHex: string;
    /** Lip / rim colour (hex). */
    readonly rimHex: string;
    /** Emblem foreground colour (hex). */
    readonly motifPrimaryHex: string;
    /** Emblem detail / outline colour (hex). */
    readonly motifDetailHex: string;
    /** Subtle surface finish: ceramic is glossy, camp tin is satin-enamel. */
    readonly roughness: number;
    readonly metalness: number;
  };
}

export interface CookingDisasterSpec {
  /** Grand playful title of the legendary kitchen mishap. */
  readonly name: string;
  /** Short label for dialogue references. */
  readonly shortLabel: string;
  /** One-sentence story told with affection (never cruelty). */
  readonly blurb: string;
  /** Tiny joke caption shown when inspecting the kitchen wall plaque. */
  readonly kitchenPlaqueNote: string;
}

export interface AiCatchphraseSpec {
  /** Her signature deadpan reply when he talks about AI. */
  readonly primaryLine: string;
  /** Gentle short variations used on repeated banter so it stays fresh. */
  readonly variants: readonly string[];
}

export interface PersonalDetailsConfig {
  readonly herCup: CupPersonalSpec;
  readonly hisCup: CupPersonalSpec;
  readonly infamousDisaster: CookingDisasterSpec;
  readonly aiCatchphrase: AiCatchphraseSpec;
}

export const PERSONAL_DETAILS: PersonalDetailsConfig = {
  // --------------------------------------------------------------------------
  // 1. HER CUP — Wide, stout, pale mint-green ceramic mug with a bumblebee
  // --------------------------------------------------------------------------
  herCup: {
    name: 'Mint-Green Bee Mug',
    shortLabel: 'Her Bee Mug',
    description:
      'A stout, cosy mint-green ceramic mug with a wide cream rim, chunky curved handle, and a bright painted bumblebee on the front.',
    visual: {
      silhouette: 'stout-ceramic',
      handleStyle: 'rounded-d',
      motif: 'bumblebee',
      radiusM: 0.058,
      heightM: 0.088,
      primaryHex: '#8ED6B8',
      secondaryHex: '#FFF8E7',
      rimHex: '#FFF8E7',
      motifPrimaryHex: '#F4C430',
      motifDetailHex: '#2D2926',
      roughness: 0.22,
      metalness: 0.04,
    },
  },

  // --------------------------------------------------------------------------
  // 2. HIS CUP — Tall, narrow navy-and-ochre striped enamel camp tankard
  //    (Nearly 1.5x taller & noticeably slimmer than hers for instant clarity!)
  // --------------------------------------------------------------------------
  hisCup: {
    name: 'Tall Striped Tin Tankard',
    shortLabel: 'His Tin Mug',
    description:
      'A tall, narrow navy-and-ochre striped enamel camp mug with a chipped tin rim, boxy handle, and a tiny painted rocket he stuck on slightly crooked.',
    visual: {
      silhouette: 'tall-camp-tin',
      handleStyle: 'boxy-metal',
      motif: 'crooked-rocket',
      radiusM: 0.042,
      heightM: 0.128,
      primaryHex: '#233D63',
      secondaryHex: '#E5A23C',
      rimHex: '#C9D0D6',
      motifPrimaryHex: '#E45746',
      motifDetailHex: '#F7F3E9',
      roughness: 0.34,
      metalness: 0.28,
    },
  },

  // --------------------------------------------------------------------------
  // 3. HIS MOST INFAMOUS COOKING DISASTER
  // --------------------------------------------------------------------------
  infamousDisaster: {
    name: 'The Great Meringue Cloud Incident',
    shortLabel: 'the Meringue Incident',
    blurb:
      'The Tuesday he wired a hairdryer to an electric whisk "for machine-learned stiff peaks" and foamed the hallway ceiling for three days.',
    kitchenPlaqueNote:
      'A faint meringue crescent still clings behind the spice shelf. Bram calls it "ambient ceiling insulation."',
  },

  // --------------------------------------------------------------------------
  // 4. WHAT SHE SAYS WHEN HE TALKS ABOUT AI
  // --------------------------------------------------------------------------
  aiCatchphrase: {
    primaryLine: 'Put the kettle on, love.',
    variants: [
      'Put the kettle on, love.',
      "Right. Kettle's on.",
      'Sounds lovely. Pass the bucket.',
    ],
  },
} as const;
