import * as THREE from 'three';
import type { CreatureId, GrimeType } from '../core/types';
import type { KitchenTextureLibrary } from '../render/textures';
import {
  mergeColoredGeometries,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';

export interface WashableCreatureRig {
  readonly creatureId: CreatureId;
  readonly root: THREE.Group;
  readonly washTargetMesh: THREE.Mesh;
  setState(rescued: boolean, washProgress: number): void;
  triggerPet(): void;
  getWorldPosition(out: THREE.Vector3): THREE.Vector3;
  update(
    dtSec: number,
    anchorPos: THREE.Vector3,
    marenPos: THREE.Vector3,
    reducedMotion: boolean,
    onHappyBurst?: (worldPos: THREE.Vector3) => void,
  ): void;
  dispose(): void;
}

interface CreatureSculptSpec {
  readonly grimeType: GrimeType;
  readonly wanderRadius: number;
  readonly wanderSpeed: number;
  readonly hopAmp: number;
  readonly cleanParts: () => ColoredGeoPart[];
  readonly grimeParts: () => ColoredGeoPart[];
}

const CREATURE_SPECS: Readonly<
  Partial<Record<CreatureId, CreatureSculptSpec>>
> = {
  // Creature #2: Basting Clucker -> Dot the Speckled Hen!
  speckled_hen: {
    grimeType: 'roast_grime',
    wanderRadius: 1.55,
    wanderSpeed: 0.62,
    hopAmp: 0.05,
    cleanParts: () => [
      // Plump rounded cream-and-cinnamon hen body
      { geometry: transformGeometry(new THREE.SphereGeometry(0.24, 14, 12), [0, 0.27, -0.02], [0, 0, 0], [0.92, 0.88, 1.18]), color: '#F7EFE0' },
      // Warm cinnamon speckled wing tufts & chest patches
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 10, 8), [-0.19, 0.29, -0.03], [0, 0, 0.22], [0.55, 0.85, 1.25]), color: '#C87C4D' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 10, 8), [0.19, 0.29, -0.03], [0, 0, -0.22], [0.55, 0.85, 1.25]), color: '#C87C4D' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.055, 8, 6), [-0.09, 0.34, 0.14]), color: '#B5663C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 6), [0.1, 0.3, 0.15]), color: '#B5663C' },
      // Cheerful upturned fan tail feathers!
      { geometry: transformGeometry(new THREE.ConeGeometry(0.12, 0.24, 8), [0, 0.42, -0.28], [-0.55, 0, 0]), color: '#9E5835' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.09, 0.2, 7), [-0.08, 0.4, -0.26], [-0.5, 0, 0.3]), color: '#E8D8BE' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.09, 0.2, 7), [0.08, 0.4, -0.26], [-0.5, 0, -0.3]), color: '#E8D8BE' },
      // Plump rounded head + scarlet comb & wattle + butter-yellow beak + dark button eyes
      { geometry: transformGeometry(new THREE.SphereGeometry(0.145, 12, 10), [0, 0.48, 0.19]), color: '#FAF3E6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.052, 8, 8), [0, 0.62, 0.2]), color: '#D9433B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.044, 8, 8), [0, 0.6, 0.13]), color: '#D9433B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.036, 8, 8), [0, 0.39, 0.28]), color: '#D9433B' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.042, 0.11, 8), [0, 0.46, 0.36], [Math.PI / 2, 0, 0]), color: '#F0AE37' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 6), [-0.08, 0.51, 0.29]), color: '#261C16' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 6), [0.08, 0.51, 0.29]), color: '#261C16' },
      // Little warm-amber feet
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.022, 0.026, 0.13, 8), [-0.08, 0.07, 0]), color: '#E69D35' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.022, 0.026, 0.13, 8), [0.08, 0.07, 0]), color: '#E69D35' },
    ],
    grimeParts: () => [
      // Waddling caramel-gravy teardrop coat with cheeky tail feathers & yellow beak poking out!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.31, 12, 10), [0, 0.3, -0.02], [0, 0, 0], [1.05, 0.94, 1.24]), color: '#6E3B1F' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.21, 10, 8), [0.08, 0.48, 0.15]), color: '#8A4E29' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.17, 9, 8), [-0.14, 0.38, -0.15]), color: '#7D4422' },
    ],
  },

  // Creature #3: Spiky Truffle-Blob -> Bramble the Hedgehog!
  hedge_piglet: {
    grimeType: 'sticky_glaze',
    wanderRadius: 1.35,
    wanderSpeed: 0.48,
    hopAmp: 0.035,
    cleanParts: () => [
      // Warm chestnut dome of painted-clay rounded quills
      { geometry: transformGeometry(new THREE.SphereGeometry(0.26, 14, 10), [0, 0.22, -0.04], [0, 0, 0], [1.05, 0.85, 1.18]), color: '#7D5136' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.23, 0), [0, 0.27, -0.09], [0.2, 0.4, 0], [1.1, 0.85, 1.15]), color: '#946241' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.06, 0.14, 6), [-0.16, 0.36, -0.06], [-0.3, 0, 0.5]), color: '#664028' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.06, 0.14, 6), [0.16, 0.36, -0.06], [-0.3, 0, -0.5]), color: '#664028' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.06, 0.15, 6), [0, 0.4, -0.14], [-0.45, 0, 0]), color: '#664028' },
      // Creamy biscuit tummy & pointed sweet snout!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 12, 10), [0, 0.17, 0.12], [0, 0, 0], [0.95, 0.82, 1.05]), color: '#F3E1C4' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.1, 0.2, 10), [0, 0.19, 0.32], [Math.PI / 2, 0, 0]), color: '#F5E4C8' },
      // Shiny dark button nose, rosy cheeks, tiny round pink ears & bright eyes!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.036, 8, 8), [0, 0.2, 0.42]), color: '#2B211C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.025, 8, 6), [-0.075, 0.24, 0.26]), color: '#261C16' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.025, 8, 6), [0.075, 0.24, 0.26]), color: '#261C16' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.048, 8, 8), [-0.14, 0.31, 0.12], [0, 0, 0], [0.9, 1.0, 0.45]), color: '#E8B7A2' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.048, 8, 8), [0.14, 0.31, 0.12], [0, 0, 0], [0.9, 1.0, 0.45]), color: '#E8B7A2' },
      // Little stubby paws
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 6), [-0.13, 0.05, 0.12]), color: '#D9A78C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 6), [0.13, 0.05, 0.12]), color: '#D9A78C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 6), [-0.13, 0.05, -0.14]), color: '#D9A78C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 6), [0.13, 0.05, -0.14]), color: '#D9A78C' },
    ],
    grimeParts: () => [
      // Glistening amber-plum Sticky Glaze truffle-blob curled up around the quills!
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.32, 1), [0, 0.26, 0], [0.2, 0.3, 0], [1.08, 0.88, 1.15]), color: '#743D56' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.16, 8, 8), [0.18, 0.34, 0.08]), color: '#9E5468' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 8, 8), [-0.18, 0.32, -0.1]), color: '#874658' },
    ],
  },

  // Creature #4: Caramel Hop-Lump -> Clover the Lop-Eared Bunny!
  orchard_bunny: {
    grimeType: 'sticky_glaze',
    wanderRadius: 1.85,
    wanderSpeed: 0.72,
    hopAmp: 0.12,
    cleanParts: () => [
      // Plump oat-cream bunny body + big cotton-puff tail!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.23, 14, 12), [0, 0.26, -0.02], [0, 0, 0], [0.95, 0.94, 1.18]), color: '#F5EAD6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.095, 10, 8), [0, 0.26, -0.28]), color: '#FFFFFF' },
      // Soft rounded head + twitchy pink nose + dark bright eyes
      { geometry: transformGeometry(new THREE.SphereGeometry(0.165, 12, 10), [0, 0.45, 0.17]), color: '#FAF2E4' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.032, 8, 6), [0, 0.44, 0.33]), color: '#E88FA0' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 8, 6), [-0.08, 0.49, 0.29]), color: '#261C16' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 8, 6), [0.08, 0.49, 0.29]), color: '#261C16' },
      // Long floppy caramel-tipped lop ears!
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.052, 0.22, 6, 10), [-0.18, 0.38, 0.12], [0.1, 0, 0.38]), color: '#D49E6A' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.052, 0.22, 6, 10), [0.18, 0.38, 0.12], [0.1, 0, -0.38]), color: '#D49E6A' },
      // Plump bunny hind feet & little front paws
      { geometry: transformGeometry(new THREE.SphereGeometry(0.068, 8, 8), [-0.13, 0.06, -0.06], [0, 0, 0], [0.85, 0.65, 1.4]), color: '#EFE0C6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.068, 8, 8), [0.13, 0.06, -0.06], [0, 0, 0], [0.85, 0.65, 1.4]), color: '#EFE0C6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 8), [-0.09, 0.06, 0.16]), color: '#EFE0C6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 8), [0.09, 0.06, 0.16]), color: '#EFE0C6' },
    ],
    grimeParts: () => [
      // Caramel-glaze hop-lump coating with bouncy blob bumps!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.32, 12, 10), [0, 0.32, 0.02], [0, 0, 0], [1.02, 1.05, 1.15]), color: '#7A4256' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.19, 10, 8), [-0.14, 0.44, 0.14]), color: '#A35E4E' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 10, 8), [0.14, 0.44, 0.14]), color: '#9C5465' },
    ],
  },

  // Creature #5: Crusty Flop-Sausage -> Mackerel the Harbour Seal Pup!
  harbour_seal: {
    grimeType: 'baked_crust',
    wanderRadius: 1.45,
    wanderSpeed: 0.45,
    hopAmp: 0.04,
    cleanParts: () => [
      // Plump silver-blue harbour seal body tapering to cheerful tail flipper
      { geometry: transformGeometry(new THREE.SphereGeometry(0.26, 14, 10), [0, 0.22, 0.02], [0, 0, 0], [0.95, 0.78, 1.45]), color: '#8EAAB8' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.14, 0.28, 8), [0, 0.16, -0.36], [-Math.PI * 0.45, 0, 0]), color: '#7D99A8' },
      // Clapping side flippers!
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.18, 5, 8), [-0.26, 0.15, 0.1], [0, 0.3, 1.05]), color: '#7995A4' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.18, 5, 8), [0.26, 0.15, 0.1], [0, -0.3, -1.05]), color: '#7995A4' },
      // Round curious seal head + creamy whisker cheeks + dark shiny nose & big glossy eyes!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.175, 12, 10), [0, 0.38, 0.24]), color: '#9FB9C6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.075, 8, 8), [-0.045, 0.34, 0.37]), color: '#E8EFF2' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.075, 8, 8), [0.045, 0.34, 0.37]), color: '#E8EFF2' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.036, 8, 6), [0, 0.38, 0.42]), color: '#241F1E' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.032, 8, 6), [-0.085, 0.43, 0.35]), color: '#1F1B1A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.032, 8, 6), [0.085, 0.43, 0.35]), color: '#1F1B1A' },
    ],
    grimeParts: () => [
      // Cracked sun-baked toffee crust shell over Mackerel's plump seal body!
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.35, 1), [0, 0.26, 0.02], [0.2, 0.3, 0], [1.0, 0.85, 1.38]), color: '#6E3B20' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.22, 0), [0, 0.42, 0.22]), color: '#9C6236' },
    ],
  },

  // Creature #6: Sooty Waddle-Beak -> Pebble the Puffin Chick!
  puffin_chick: {
    grimeType: 'roast_grime',
    wanderRadius: 1.5,
    wanderSpeed: 0.65,
    hopAmp: 0.065,
    cleanParts: () => [
      // Tuxedo slate-navy back & warm snowy cream belly
      { geometry: transformGeometry(new THREE.SphereGeometry(0.22, 12, 10), [0, 0.28, -0.02], [0, 0, 0], [0.95, 1.1, 1.0]), color: '#2D3A4B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.185, 12, 10), [0, 0.26, 0.08], [0, 0, 0], [0.9, 1.05, 0.88]), color: '#FAF5EB' },
      // Rounded navy wings
      { geometry: transformGeometry(new THREE.SphereGeometry(0.12, 8, 8), [-0.19, 0.28, -0.01], [0, 0, 0.2], [0.45, 0.95, 1.1]), color: '#253140' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.12, 8, 8), [0.19, 0.28, -0.01], [0, 0, -0.2], [0.45, 0.95, 1.1]), color: '#253140' },
      // Puffin head + bright white cheek discs + cheerful tangerine-and-gold puffin beak!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.155, 12, 10), [0, 0.49, 0.08]), color: '#2D3A4B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.095, 8, 8), [-0.085, 0.48, 0.14]), color: '#FAF5EB' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.095, 8, 8), [0.085, 0.48, 0.14]), color: '#FAF5EB' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.072, 0.16, 8), [0, 0.47, 0.28], [Math.PI / 2, 0, 0]), color: '#F06A35' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.068, 0.04, 8), [0, 0.47, 0.22], [Math.PI / 2, 0, 0]), color: '#F6C84C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 8, 6), [-0.08, 0.52, 0.21]), color: '#1B1918' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 8, 6), [0.08, 0.52, 0.21]), color: '#1B1918' },
      // Bright orange webbed feet
      { geometry: transformGeometry(new THREE.BoxGeometry(0.09, 0.04, 0.12), [-0.08, 0.04, 0.04]), color: '#F0753A' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.09, 0.04, 0.12), [0.08, 0.04, 0.04]), color: '#F0753A' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.3, 1), [0, 0.34, 0.02], [0.1, 0.2, 0], [1.0, 1.15, 1.0]), color: '#61341D' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.18, 0), [0, 0.52, 0.08]), color: '#8A522C' },
    ],
  },

  // Creature #7: Gravy-Pot Scuttler -> Crumpet the Teacup Hermit Crab!
  teacup_crab: {
    grimeType: 'baked_crust',
    wanderRadius: 1.3,
    wanderSpeed: 0.78,
    hopAmp: 0.03,
    cleanParts: () => [
      // Tilted pale-blue & cream floral porcelain teacup shell on Crumpet's back!
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.24, 0.16, 0.28, 14), [0, 0.26, -0.06], [-0.42, 0, 0]), color: '#B4E0EC' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.23, 0.02, 6, 14), [0, 0.36, -0.11], [Math.PI / 2 - 0.42, 0, 0]), color: '#F4CE65' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.095, 0.022, 6, 12), [0.22, 0.28, -0.06]), color: '#FFF7E8' },
      // Cheerful coral-orange crab body, waving pincers & tall cute eye-stalks peeking out!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 10, 8), [0, 0.14, 0.14], [0, 0, 0], [1.2, 0.75, 0.95]), color: '#EE6F52' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.082, 8, 8), [-0.18, 0.19, 0.26]), color: '#F47C5E' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.082, 8, 8), [0.18, 0.19, 0.26]), color: '#F47C5E' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 6), [-0.06, 0.24, 0.2]), color: '#EE6F52' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 6), [0.06, 0.24, 0.2]), color: '#EE6F52' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.03, 8, 6), [-0.06, 0.3, 0.21]), color: '#221C1A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.03, 8, 6), [0.06, 0.3, 0.21]), color: '#221C1A' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.32, 1), [0, 0.26, -0.02], [0.2, 0.5, 0], [1.05, 0.95, 1.08]), color: '#6E3B20' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.16, 8, 8), [0, 0.18, 0.2]), color: '#945B32' },
    ],
  },

  // Creature #8: Slick Dipper-Tube -> Salty the Coastal Otter!
  coastal_otter: {
    grimeType: 'sticky_glaze',
    wanderRadius: 1.65,
    wanderSpeed: 0.68,
    hopAmp: 0.055,
    cleanParts: () => [
      // Warm cocoa-chestnut sleek otter body + flat otter rudder tail + creamy tummy bib!
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.17, 0.36, 8, 12), [0, 0.22, 0], [Math.PI * 0.42, 0, 0]), color: '#8C5B3C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 10, 8), [0, 0.22, 0.14], [0, 0, 0], [0.9, 0.85, 1.1]), color: '#F2DEC0' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.12, 0.06, 0.34), [0, 0.13, -0.36], [-0.15, 0, 0]), color: '#784A2F' },
      // Sweet round otter head + tiny round ears + dark nose + shiny pearl clam held on tummy!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.165, 12, 10), [0, 0.36, 0.24]), color: '#9A6746' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.055, 8, 8), [-0.13, 0.44, 0.2]), color: '#784A2F' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.055, 8, 8), [0.13, 0.44, 0.2]), color: '#784A2F' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.036, 8, 6), [0, 0.36, 0.4]), color: '#241B17' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.025, 8, 6), [-0.075, 0.4, 0.35]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.025, 8, 6), [0.075, 0.4, 0.35]), color: '#1F1815' },
      // Shiny pale-pearl clam clutched cheerfully in Salty's paws!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.085, 10, 8), [0, 0.2, 0.32], [0, 0, 0], [1.2, 0.65, 0.9]), color: '#FFF7EC' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.32, 12, 10), [0, 0.26, 0.04], [0, 0, 0], [0.95, 0.92, 1.38]), color: '#783F56' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.2, 10, 8), [0, 0.38, 0.22]), color: '#9B5668' },
    ],
  },

  // Creature #9: Taffy Feather-Ball -> Biscuit the Barn Owlet!
  barn_owlet: {
    grimeType: 'taffy_vine',
    wanderRadius: 1.4,
    wanderSpeed: 0.52,
    hopAmp: 0.08,
    cleanParts: () => [
      // Plump biscuit-and-cream rounded owlet body + speckled warm-honey wings
      { geometry: transformGeometry(new THREE.SphereGeometry(0.22, 12, 10), [0, 0.28, 0], [0, 0, 0], [0.95, 1.12, 0.95]), color: '#F6EAD2' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-0.18, 0.28, -0.02], [0, 0, 0.18], [0.45, 0.92, 1.05]), color: '#D4A56A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [0.18, 0.28, -0.02], [0, 0, -0.18], [0.45, 0.92, 1.05]), color: '#D4A56A' },
      // Heart-shaped snowy barn-owl facial disc + huge warm golden-amber eyes + little beak + fluffy ear tufts!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.175, 12, 10), [0, 0.5, 0.04]), color: '#D8AB70' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.145, 10, 8), [0, 0.49, 0.11], [0, 0, 0], [1.08, 0.92, 0.55]), color: '#FFF8EB' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.044, 8, 6), [-0.068, 0.52, 0.18]), color: '#F5B83B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.044, 8, 6), [0.068, 0.52, 0.18]), color: '#F5B83B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 6), [-0.068, 0.52, 0.215]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 6), [0.068, 0.52, 0.215]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.036, 0.08, 6), [0, 0.46, 0.22], [Math.PI / 2, 0, 0]), color: '#E09A3E' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.055, 0.11, 6), [-0.12, 0.65, 0.04], [0, 0, 0.35]), color: '#C99658' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.055, 0.11, 6), [0.12, 0.65, 0.04], [0, 0, -0.35]), color: '#C99658' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.32, 12, 10), [0, 0.36, 0.02], [0, 0, 0], [1.0, 1.15, 1.0]), color: '#7D2F4C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.2, 10, 8), [0, 0.54, 0.08]), color: '#A8523A' },
    ],
  },

  // Creature #10: Sticky Bush-Tail -> Russet the Red Squirrel!
  red_squirrel: {
    grimeType: 'sticky_glaze',
    wanderRadius: 1.75,
    wanderSpeed: 0.82,
    hopAmp: 0.09,
    cleanParts: () => [
      // Bright cinnamon-russet body + cream belly + HUGE curved bottle-brush tail!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 12, 10), [0, 0.22, 0.02], [0, 0, 0], [0.9, 1.05, 1.15]), color: '#C85E32' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13, 10, 8), [0, 0.21, 0.12], [0, 0, 0], [0.85, 0.95, 0.8]), color: '#FAF0DC' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.115, 0.28, 6, 10), [0, 0.36, -0.22], [-0.45, 0, 0]), color: '#D46A3B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13, 10, 8), [0, 0.52, -0.25]), color: '#E07846' },
      // Perky head + tufted ears + shiny black eyes + tiny blue Fizzberry clutched in paws!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.135, 10, 8), [0, 0.38, 0.16]), color: '#D46A3B' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.04, 0.1, 6), [-0.09, 0.51, 0.14], [0, 0, 0.2]), color: '#B54E24' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.04, 0.1, 6), [0.09, 0.51, 0.14], [0, 0, -0.2]), color: '#B54E24' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [-0.07, 0.41, 0.26]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [0.07, 0.41, 0.26]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 8, 8), [0, 0.22, 0.24]), color: '#6BC9EA' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.28, 10, 8), [0, 0.28, -0.04], [0, 0, 0], [1.0, 1.05, 1.3]), color: '#82344E' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 8, 8), [0, 0.46, -0.2]), color: '#AD5838' },
    ],
  },

  // Creature #11: Domed Gravy-Pie -> Teacosy the Moss-Tortoise!
  moss_tortoise: {
    grimeType: 'roast_grime',
    wanderRadius: 1.15,
    wanderSpeed: 0.3,
    hopAmp: 0.02,
    cleanParts: () => [
      // Plump sage-moss domed tortoiseshell + warm golden chamomile bloom right on top!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.28, 14, 10), [0, 0.2, -0.02], [0, 0, 0], [1.08, 0.78, 1.2]), color: '#6F9F63' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.28, 0.042, 6, 14), [0, 0.14, -0.02], [Math.PI / 2, 0, 0]), color: '#8F6A44' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.095, 0.095, 0.025, 10), [0, 0.43, -0.02]), color: '#FFFDF5' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.048, 8, 6), [0, 0.455, -0.02]), color: '#F8C940' },
      // Gentle olive tortoise head + warm button eyes + stubby legs!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 10, 8), [0, 0.2, 0.32]), color: '#8BB870' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.02, 6, 6), [-0.055, 0.23, 0.4]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.02, 6, 6), [0.055, 0.23, 0.4]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8), [-0.18, 0.06, 0.16]), color: '#7FA864' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8), [0.18, 0.06, 0.16]), color: '#7FA864' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8), [-0.18, 0.06, -0.18]), color: '#7FA864' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8), [0.18, 0.06, -0.18]), color: '#7FA864' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.34, 12, 10), [0, 0.23, 0], [0, 0, 0], [1.1, 0.85, 1.24]), color: '#783249' },
    ],
  },

  // Creature #12: Geyser-Tailed Trickster -> Marmalade the Fox Kit!
  woodland_fox: {
    grimeType: 'taffy_vine',
    wanderRadius: 1.85,
    wanderSpeed: 0.76,
    hopAmp: 0.075,
    cleanParts: () => [
      // Bright marmalade-orange fox body + snowy cream bib + huge white-tipped brush tail!
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.16, 0.3, 6, 10), [0, 0.24, 0], [Math.PI * 0.45, 0, 0]), color: '#E67A35' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13, 10, 8), [0, 0.25, 0.16]), color: '#FFF7EA' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.1, 0.28, 6, 10), [0, 0.24, -0.32], [1.05, 0, 0]), color: '#E67A35' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.095, 8, 8), [0, 0.3, -0.48]), color: '#FFFFFF' },
      // Pointed fox kit head + snowy cheeks + big dark-tipped pointy ears + dark button nose!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.155, 12, 10), [0, 0.4, 0.22]), color: '#EE843E' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.085, 0.18, 8), [0, 0.37, 0.38], [Math.PI / 2, 0, 0]), color: '#FFF6E8' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.03, 6, 6), [0, 0.38, 0.47]), color: '#221B18' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.068, 0.18, 6), [-0.11, 0.56, 0.2], [0, 0, 0.22]), color: '#382B24' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.068, 0.18, 6), [0.11, 0.56, 0.2], [0, 0, -0.22]), color: '#382B24' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [-0.07, 0.43, 0.34]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [0.07, 0.43, 0.34]), color: '#1F1815' },
      // Dainty dark socks
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8), [-0.1, 0.08, 0.14]), color: '#3D2E27' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8), [0.1, 0.08, 0.14]), color: '#3D2E27' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8), [-0.1, 0.08, -0.14]), color: '#3D2E27' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8), [0.1, 0.08, -0.14]), color: '#3D2E27' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.3, 12, 10), [0, 0.28, 0.04], [0, 0, 0], [1.0, 0.96, 1.35]), color: '#783B54' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 8, 8), [0, 0.42, 0.22]), color: '#A1564E' },
    ],
  },

  // Creature #13: Shaggy Gravy-Mop -> Hamish the Highland Calf!
  highland_calf: {
    grimeType: 'roast_grime',
    wanderRadius: 1.5,
    wanderSpeed: 0.42,
    hopAmp: 0.04,
    cleanParts: () => [
      // Plump shaggy ginger-ochre Highland calf body + wagging tufted tail
      { geometry: transformGeometry(new THREE.SphereGeometry(0.28, 14, 10), [0, 0.34, 0], [0, 0, 0], [0.95, 0.9, 1.32]), color: '#C87236' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.26, 0), [0, 0.38, -0.02], [0.1, 0.3, 0], [1.0, 0.9, 1.25]), color: '#D67F3E' },
      // Big head + iconic shaggy ginger fringe + warm pink muzzle + curved baby cream horns!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.19, 12, 10), [0, 0.46, 0.32]), color: '#CE783B' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.16, 0), [0, 0.56, 0.36], [0, 0, 0], [1.25, 0.72, 0.85]), color: '#DF8B49' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.1, 10, 8), [0, 0.38, 0.48], [0, 0, 0], [1.15, 0.78, 0.85]), color: '#F2B8A8' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.042, 0.16, 8), [-0.17, 0.62, 0.3], [0, 0, 0.55]), color: '#F5EAD2' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.042, 0.16, 8), [0.17, 0.62, 0.3], [0, 0, -0.55]), color: '#F5EAD2' },
      // Sturdy ginger legs
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.052, 0.056, 0.24, 8), [-0.14, 0.12, 0.18]), color: '#B5632B' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.052, 0.056, 0.24, 8), [0.14, 0.12, 0.18]), color: '#B5632B' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.052, 0.056, 0.24, 8), [-0.14, 0.12, -0.18]), color: '#B5632B' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.052, 0.056, 0.24, 8), [0.14, 0.12, -0.18]), color: '#B5632B' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.38, 1), [0, 0.36, 0.05], [0.2, 0.2, 0], [1.02, 0.96, 1.38]), color: '#5E2B4A' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.24, 0), [0, 0.5, 0.32]), color: '#A3742C' },
    ],
  },

  // Creature #14: Crust-Horned Hopper -> Thistle the Mountain Goat Kid!
  mountain_goat: {
    grimeType: 'baked_crust',
    wanderRadius: 1.7,
    wanderSpeed: 0.72,
    hopAmp: 0.11,
    cleanParts: () => [
      // Snowy-cream mountain goat body + fluffy tail + grey hooves
      { geometry: transformGeometry(new THREE.SphereGeometry(0.22, 12, 10), [0, 0.32, 0], [0, 0, 0], [0.88, 0.92, 1.25]), color: '#FAF6EC' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.08, 8, 6), [0, 0.38, -0.28]), color: '#FFFFFF' },
      // Perky goat head + cute chin beard + honey horns + bright dark eyes!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 10, 8), [0, 0.48, 0.24]), color: '#FFFBF2' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.05, 0.12, 6), [0, 0.34, 0.33]), color: '#EDE4D0' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.036, 0.18, 6), [-0.08, 0.65, 0.2], [-0.35, 0, 0.18]), color: '#D8A85A' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.036, 0.18, 6), [0.08, 0.65, 0.2], [-0.35, 0, -0.18]), color: '#D8A85A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [-0.075, 0.51, 0.35]), color: '#221B18' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [0.075, 0.51, 0.35]), color: '#221B18' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.04, 0.22, 8), [-0.11, 0.11, 0.14]), color: '#706A64' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.04, 0.22, 8), [0.11, 0.11, 0.14]), color: '#706A64' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.04, 0.22, 8), [-0.11, 0.11, -0.14]), color: '#706A64' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.04, 0.22, 8), [0.11, 0.11, -0.14]), color: '#706A64' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.32, 1), [0, 0.36, 0.02], [0.1, 0.4, 0], [0.95, 1.0, 1.28]), color: '#612E4C' },
    ],
  },

  // Creature #15: Swirl-Mist Slink -> Heather the Pine Marten!
  pine_marten: {
    grimeType: 'sticky_glaze',
    wanderRadius: 1.8,
    wanderSpeed: 0.8,
    hopAmp: 0.065,
    cleanParts: () => [
      // Sleek chestnut-chocolate woodland marten + butter-gold throat bib + long plush tail!
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.14, 0.34, 6, 10), [0, 0.2, 0], [Math.PI * 0.45, 0, 0]), color: '#6E4630' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.115, 8, 8), [0, 0.22, 0.18]), color: '#F5CB68' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.08, 0.32, 6, 8), [0, 0.2, -0.34], [1.15, 0, 0]), color: '#5A3724' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.135, 10, 8), [0, 0.35, 0.24]), color: '#7A4E36' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.048, 8, 6), [-0.1, 0.44, 0.22]), color: '#8F6046' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.048, 8, 6), [0.1, 0.44, 0.22]), color: '#8F6046' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [-0.065, 0.38, 0.35]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [0.065, 0.38, 0.35]), color: '#1F1815' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.28, 10, 8), [0, 0.25, 0.02], [0, 0, 0], [0.95, 0.9, 1.42]), color: '#6A3A20' },
    ],
  },

  // Creature #16: Cloud-Grime Chirper -> Larkin the Meadow Skylark!
  meadow_skylark: {
    grimeType: 'royal_crust',
    wanderRadius: 1.6,
    wanderSpeed: 0.85,
    hopAmp: 0.14,
    cleanParts: () => [
      // Plump golden-buff skylark songbird with perky crest & joyful spread wings!
      { geometry: transformGeometry(new THREE.SphereGeometry(0.19, 12, 10), [0, 0.3, 0], [0, 0, 0], [0.95, 0.95, 1.2]), color: '#DFB67E' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 10, 8), [0, 0.27, 0.09]), color: '#FAF2E2' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13, 8, 8), [-0.21, 0.34, -0.02], [0, 0, 0.45], [1.25, 0.32, 0.9]), color: '#C4945B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13, 8, 8), [0.21, 0.34, -0.02], [0, 0, -0.45], [1.25, 0.32, 0.9]), color: '#C4945B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.135, 10, 8), [0, 0.46, 0.16]), color: '#E5BC84' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.055, 0.12, 6), [0, 0.59, 0.13], [-0.35, 0, 0]), color: '#B8874E' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.036, 0.09, 6), [0, 0.45, 0.31], [Math.PI / 2, 0, 0]), color: '#F0AE37' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [-0.07, 0.49, 0.25]), color: '#1F1815' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 6, 6), [0.07, 0.49, 0.25]), color: '#1F1815' },
    ],
    grimeParts: () => [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.28, 10, 8), [0, 0.34, 0.04]), color: '#5E2D4C' },
    ],
  },
};

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Creates a handmade painted-clay washable island creature (Dot the Speckled Hen,
 * Bramble the Hedgehog, Clover the Lop-Eared Bunny) using the unified OpaquePBR
 * shader program (0 new WebGL programs, 2 draw calls total!).
 */
export function createWashableCreature(
  creatureId: CreatureId,
  textures: KitchenTextureLibrary,
  options?: { readonly castShadow?: boolean },
): WashableCreatureRig {
  const spec = CREATURE_SPECS[creatureId] ?? CREATURE_SPECS.speckled_hen!;
  const allowShadow = options?.castShadow ?? true;
  const root = new THREE.Group();
  root.name = `Creature_${creatureId}`;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const toyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.72,
    }),
  );
  const grimeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: spec.grimeType === 'sticky_glaze' || spec.grimeType === 'taffy_vine' ? 0.16 : 0.28,
      metalness: spec.grimeType === 'sticky_glaze' || spec.grimeType === 'taffy_vine' ? 0.12 : 0.05,
    }),
  );

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const cleanMesh = new THREE.Mesh(
    trackGeo(mergeColoredGeometries(spec.cleanParts())),
    toyMat,
  );
  cleanMesh.castShadow = allowShadow;
  cleanMesh.userData.creatureId = creatureId;
  bodyPivot.add(cleanMesh);

  const grimeCoat = new THREE.Mesh(
    trackGeo(mergeColoredGeometries(spec.grimeParts())),
    grimeMat,
  );
  grimeCoat.castShadow = allowShadow;
  grimeCoat.userData.creatureId = creatureId;
  bodyPivot.add(grimeCoat);

  let rescued = false;
  let washProgress = 0;
  let petTimer = 0;
  let rescueSpinTimer = 0;
  let elapsed = Math.random() * 6.28;
  const _goal = new THREE.Vector3();
  const _worldPos = new THREE.Vector3();

  return {
    creatureId,
    root,
    washTargetMesh: grimeCoat,
    setState(isRescued: boolean, progress: number): void {
      const justRescued = !rescued && isRescued;
      rescued = isRescued;
      washProgress = Math.max(0, Math.min(1, progress));
      if (justRescued) {
        rescueSpinTimer = 1.05;
      }
      // Detach grimeCoat completely once rescued -> 1 draw call per living Farmstead animal!
      if (rescued) {
        if (grimeCoat.parent) bodyPivot.remove(grimeCoat);
      } else {
        if (!grimeCoat.parent) bodyPivot.add(grimeCoat);
        const shrink = 1.0 - washProgress * 0.44;
        grimeCoat.scale.set(shrink, shrink, shrink);
      }
    },
    triggerPet(): void {
      petTimer = 0.88;
    },
    getWorldPosition(out: THREE.Vector3): THREE.Vector3 {
      return root.getWorldPosition(out);
    },
    update(dtSec, anchorPos, marenPos, reducedMotion, onHappyBurst): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      // Gentle wandering around home anchor (slows/faces Maren warmly when rescued & near!)
      const angle = elapsed * spec.wanderSpeed;
      _goal.set(
        anchorPos.x + Math.cos(angle) * spec.wanderRadius * (rescued ? 1.0 : 0.48),
        0,
        anchorPos.z + Math.sin(angle * 0.82) * (spec.wanderRadius * 0.72) * (rescued ? 1.0 : 0.48),
      );
      if (rescued && root.position.distanceTo(marenPos) < 2.6) {
        const lookAngle = Math.atan2(marenPos.x - root.position.x, marenPos.z - root.position.z);
        root.rotation.y = lerpAngle(root.rotation.y, lookAngle, Math.min(1, dt * 5.2));
      } else {
        const dx = _goal.x - root.position.x;
        const dz = _goal.z - root.position.z;
        root.position.x += dx * Math.min(1, dt * 1.45);
        root.position.z += dz * Math.min(1, dt * 1.45);
        if (dx * dx + dz * dz > 0.0004) {
          root.rotation.y = lerpAngle(root.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 4.5));
        }
      }

      let bounceY = Math.abs(Math.sin(elapsed * (rescued ? 4.4 : 3.2))) * spec.hopAmp * m;
      if (rescueSpinTimer > 0) {
        rescueSpinTimer = Math.max(0, rescueSpinTimer - dt);
        const p = 1 - rescueSpinTimer / 1.05;
        bodyPivot.rotation.y = p * Math.PI * 4 * m;
        bounceY += Math.sin(p * Math.PI) * 0.42 * m;
        if (rescueSpinTimer === 0 && onHappyBurst) {
          onHappyBurst(root.getWorldPosition(_worldPos).setY(0.55));
        }
      } else if (petTimer > 0) {
        petTimer = Math.max(0, petTimer - dt);
        const p = 1 - petTimer / 0.88;
        bounceY += Math.sin(p * Math.PI * 2) * 0.16 * m;
        bodyPivot.rotation.z = Math.sin(p * Math.PI * 4) * 0.16 * m;
      } else {
        bodyPivot.rotation.y = 0;
        bodyPivot.rotation.z = Math.sin(elapsed * 3.1) * 0.04 * m;
      }
      bodyPivot.position.y = Math.max(0, bounceY);
    },
    dispose(): void {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
