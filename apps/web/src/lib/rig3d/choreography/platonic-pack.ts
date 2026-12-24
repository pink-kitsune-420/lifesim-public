import { defaultChoreographyRegistry, type ChoreographyRegistry } from './registry';
import type { ActivityGraph } from './types';

/**
 * Built-in Base platonic & social `ActivityGraph` templates.
 * All templates are `adultOnly: false`, versioned (`1`), and leave every
 * role's `allowContact` set to `false` until explicitly granted at runtime.
 */
export const PLATONIC_ACTIVITY_GRAPHS: readonly ActivityGraph[] = Object.freeze([
  {
    id: 'base.handshake',
    version: 1,
    label: 'Handshake',
    category: 'platonic',
    adultOnly: false,
    minActors: 2,
    maxActors: 2,
    roles: [
      { roleId: 'lead', label: 'Greeter', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
      { roleId: 'partner', label: 'Partner', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
    ],
    constraints: [
      {
        id: 'handshake-spacing',
        kind: 'proximity',
        fromRole: 'lead',
        fromSocket: 'chest_front',
        toRole: 'partner',
        toSocket: 'chest_front',
        priority: 90,
        targetGapMm: 620,
        stiffness01: 0.75,
      },
    ],
    handGrips: [
      { roleId: 'lead', side: 'right', targetRole: 'partner', targetSocket: 'hand_r', pose: 'cylinder-grip' },
      { roleId: 'partner', side: 'right', targetRole: 'lead', targetSocket: 'hand_r', pose: 'cylinder-grip' },
    ],
    gaze: [
      { roleId: 'lead', targetRole: 'partner', targetSocket: 'mouth', weight01: 0.9 },
      { roleId: 'partner', targetRole: 'lead', targetSocket: 'mouth', weight01: 0.9 },
    ],
  },
  {
    id: 'base.hug',
    version: 1,
    label: 'Hug',
    category: 'romance',
    adultOnly: false,
    minActors: 2,
    maxActors: 2,
    roles: [
      { roleId: 'lead', label: 'Embracer', preferredStances: ['stand'], canEscalatePosture: true, allowContact: false },
      { roleId: 'partner', label: 'Partner', preferredStances: ['stand'], canEscalatePosture: true, allowContact: false },
    ],
    constraints: [
      {
        id: 'hug-chest',
        kind: 'contact',
        fromRole: 'lead',
        fromSocket: 'chest_front',
        toRole: 'partner',
        toSocket: 'chest_front',
        priority: 100,
        targetGapMm: 210,
        maxTensionMm: 110,
        stiffness01: 0.9,
      },
    ],
    // Asymmetric over-under embrace: lead wraps low (waist/lower back), partner wraps high (shoulders/upper back)
    // matching opposite facing sides (+X ↔ -X) so arms never cross or collide at the same height.
    handGrips: [
      { roleId: 'lead', side: 'left', targetRole: 'partner', targetSocket: 'back_lower_r', pose: 'palm-rest' },
      { roleId: 'lead', side: 'right', targetRole: 'partner', targetSocket: 'back_lower_l', pose: 'palm-rest' },
      { roleId: 'partner', side: 'left', targetRole: 'lead', targetSocket: 'back_upper_r', pose: 'palm-rest' },
      { roleId: 'partner', side: 'right', targetRole: 'lead', targetSocket: 'back_upper_l', pose: 'palm-rest' },
    ],
    gaze: [
      { roleId: 'lead', targetRole: 'partner', targetSocket: 'cheek_r', weight01: 0.85 },
      { roleId: 'partner', targetRole: 'lead', targetSocket: 'cheek_l', weight01: 0.85 },
    ],
    rhythm: {
      id: 'hug-breath',
      waveform: 'breath',
      bpm: 14,
      phaseOffset01: 0,
      targets: [
        { roleId: 'lead', channel: 'spine_pitch', amplitude: 0.02 },
        { roleId: 'partner', channel: 'spine_pitch', amplitude: 0.02 },
        { roleId: 'lead', channel: 'pelvis_y', amplitude: 0.006 },
        { roleId: 'partner', channel: 'pelvis_y', amplitude: 0.006 },
      ],
    },
  },
  {
    id: 'base.shoulder-pat',
    version: 1,
    label: 'Shoulder Pat',
    category: 'care',
    adultOnly: false,
    minActors: 2,
    maxActors: 2,
    roles: [
      { roleId: 'supporter', label: 'Supporter', preferredStances: ['stand'], canEscalatePosture: true, allowContact: false },
      { roleId: 'friend', label: 'Friend', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
    ],
    constraints: [
      {
        id: 'shoulder-pat-side',
        kind: 'proximity',
        fromRole: 'supporter',
        fromSocket: 'shoulder_r',
        toRole: 'friend',
        toSocket: 'shoulder_l',
        priority: 85,
        targetGapMm: 420,
        stiffness01: 0.7,
      },
    ],
    handGrips: [{ roleId: 'supporter', side: 'right', targetRole: 'friend', targetSocket: 'shoulder_l', pose: 'palm-rest' }],
    gaze: [
      { roleId: 'supporter', targetRole: 'friend', targetSocket: 'mouth', weight01: 0.8 },
      { roleId: 'friend', targetRole: 'supporter', targetSocket: 'mouth', weight01: 0.65 },
    ],
  },
  {
    id: 'base.slow-dance',
    version: 1,
    label: 'Slow Dance',
    category: 'romance',
    adultOnly: false,
    minActors: 2,
    maxActors: 2,
    roles: [
      { roleId: 'lead', label: 'Lead', preferredStances: ['stand'], canEscalatePosture: true, allowContact: false },
      { roleId: 'follow', label: 'Follow', preferredStances: ['stand'], canEscalatePosture: true, allowContact: false },
    ],
    constraints: [
      {
        id: 'dance-frame',
        kind: 'proximity',
        fromRole: 'lead',
        fromSocket: 'chest_front',
        toRole: 'follow',
        toSocket: 'chest_front',
        priority: 95,
        targetGapMm: 340,
        maxTensionMm: 120,
        stiffness01: 0.82,
      },
    ],
    handGrips: [
      { roleId: 'lead', side: 'left', targetRole: 'follow', targetSocket: 'hand_r', pose: 'interlace' },
      { roleId: 'lead', side: 'right', targetRole: 'follow', targetSocket: 'back_lower_l', pose: 'palm-rest' },
      { roleId: 'follow', side: 'left', targetRole: 'lead', targetSocket: 'shoulder_r', pose: 'palm-rest' },
      { roleId: 'follow', side: 'right', targetRole: 'lead', targetSocket: 'hand_l', pose: 'interlace' },
    ],
    gaze: [
      { roleId: 'lead', targetRole: 'follow', targetSocket: 'mouth', weight01: 0.9 },
      { roleId: 'follow', targetRole: 'lead', targetSocket: 'mouth', weight01: 0.9 },
    ],
    rhythm: {
      id: 'dance-sway',
      waveform: 'sway',
      bpm: 24,
      phaseOffset01: 0,
      targets: [
        { roleId: 'lead', channel: 'sway_x', amplitude: 0.04 },
        { roleId: 'follow', channel: 'sway_x', amplitude: 0.04 },
        { roleId: 'lead', channel: 'head_nod', amplitude: 0.02 },
        { roleId: 'follow', channel: 'head_nod', amplitude: -0.02 },
      ],
    },
  },
  {
    id: 'base.couch-cuddle',
    version: 1,
    label: 'Couch Cuddle',
    category: 'care',
    adultOnly: false,
    minActors: 2,
    maxActors: 4,
    furniture: { kind: 'couch', optional: false },
    roles: [
      { roleId: 'seat-left', label: 'Left Seat', preferredStances: ['sit'], canEscalatePosture: false, allowContact: false },
      { roleId: 'seat-right', label: 'Right Seat', preferredStances: ['sit'], canEscalatePosture: false, allowContact: false },
    ],
    expansionRoleTemplate: { roleId: 'guest', label: 'Guest', preferredStances: ['sit'], canEscalatePosture: false, allowContact: false },
    constraints: [
      {
        id: 'couch-anchor-a',
        kind: 'support',
        fromRole: 'seat-left',
        fromSocket: 'pelvis_rear',
        toRole: 'scene',
        toSocket: 'furniture:couch_seat_l',
        priority: 110,
      },
      {
        id: 'couch-anchor-b',
        kind: 'support',
        fromRole: 'seat-right',
        fromSocket: 'pelvis_rear',
        toRole: 'scene',
        toSocket: 'furniture:couch_seat_r',
        priority: 110,
      },
      {
        id: 'couch-pair-proximity',
        kind: 'proximity',
        fromRole: 'seat-right',
        fromSocket: 'shoulder_r',
        toRole: 'seat-left',
        toSocket: 'shoulder_l',
        priority: 85,
        targetGapMm: 220,
        stiffness01: 0.5,
        lateralOnly: true,
        preserveFacing: true,
      },
    ],
    handGrips: [
      { roleId: 'seat-left', side: 'left', targetRole: 'seat-right', targetSocket: 'back_lower_r', pose: 'palm-rest' },
      { roleId: 'seat-right', side: 'right', targetRole: 'seat-left', targetSocket: 'knee_l', pose: 'palm-rest' },
    ],
    gaze: [
      { roleId: 'seat-left', targetRole: 'seat-right', targetSocket: 'mouth', weight01: 0.7 },
      { roleId: 'seat-right', targetRole: 'seat-left', targetSocket: 'mouth', weight01: 0.7 },
    ],
  },
  {
    id: 'base.carry-lift',
    version: 1,
    label: 'Carry Lift',
    category: 'care',
    adultOnly: false,
    minActors: 2,
    maxActors: 2,
    roles: [
      { roleId: 'carrier', label: 'Carrier', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
      { roleId: 'carried', label: 'Carried', preferredStances: ['sit', 'recline'], canEscalatePosture: true, allowContact: false },
    ],
    constraints: [
      {
        id: 'carry-support',
        kind: 'support',
        fromRole: 'carried',
        fromSocket: 'back_mid',
        toRole: 'carrier',
        toSocket: 'chest_front',
        priority: 100,
        targetGapMm: 220,
        maxTensionMm: 95,
        stiffness01: 0.88,
      },
    ],
    handGrips: [
      { roleId: 'carrier', side: 'left', targetRole: 'carried', targetSocket: 'back_lower_r', pose: 'palm-rest' },
      { roleId: 'carrier', side: 'right', targetRole: 'carried', targetSocket: 'knee_l', pose: 'palm-rest' },
      { roleId: 'carried', side: 'right', targetRole: 'carrier', targetSocket: 'shoulder_l', pose: 'palm-rest' },
    ],
    gaze: [
      { roleId: 'carrier', targetRole: 'carried', targetSocket: 'mouth', weight01: 0.75 },
      { roleId: 'carried', targetRole: 'carrier', targetSocket: 'mouth', weight01: 0.8 },
    ],
  },
  {
    id: 'base.sparring-clinch',
    version: 1,
    label: 'Sparring Clinch',
    category: 'sparring',
    adultOnly: false,
    minActors: 2,
    maxActors: 2,
    roles: [
      { roleId: 'fighter-a', label: 'Fighter A', preferredStances: ['crouch', 'stand'], canEscalatePosture: true, allowContact: false },
      { roleId: 'fighter-b', label: 'Fighter B', preferredStances: ['crouch', 'stand'], canEscalatePosture: true, allowContact: false },
    ],
    constraints: [
      {
        id: 'clinch-guard',
        kind: 'proximity',
        fromRole: 'fighter-a',
        fromSocket: 'chest_front',
        toRole: 'fighter-b',
        toSocket: 'chest_front',
        priority: 95,
        targetGapMm: 460,
        stiffness01: 0.8,
      },
    ],
    handGrips: [
      { roleId: 'fighter-a', side: 'left', targetRole: 'fighter-b', targetSocket: 'shoulder_r', pose: 'cylinder-grip' },
      { roleId: 'fighter-a', side: 'right', targetRole: 'fighter-b', targetSocket: 'shoulder_l', pose: 'cylinder-grip' },
      { roleId: 'fighter-b', side: 'left', targetRole: 'fighter-a', targetSocket: 'shoulder_r', pose: 'cylinder-grip' },
      { roleId: 'fighter-b', side: 'right', targetRole: 'fighter-a', targetSocket: 'shoulder_l', pose: 'cylinder-grip' },
    ],
    gaze: [
      { roleId: 'fighter-a', targetRole: 'fighter-b', targetSocket: 'chest_front', weight01: 0.9 },
      { roleId: 'fighter-b', targetRole: 'fighter-a', targetSocket: 'chest_front', weight01: 0.9 },
    ],
    rhythm: {
      id: 'sparring-breath',
      waveform: 'breath',
      bpm: 28,
      phaseOffset01: 0.1,
      targets: [
        { roleId: 'fighter-a', channel: 'pelvis_y', amplitude: 0.018 },
        { roleId: 'fighter-b', channel: 'pelvis_y', amplitude: -0.018 },
      ],
    },
  },
  {
    id: 'base.sitting-circle',
    version: 1,
    label: 'Sitting Circle',
    category: 'group',
    adultOnly: false,
    minActors: 3,
    maxActors: null,
    furniture: { kind: 'none', optional: true },
    roles: [
      { roleId: 'host', label: 'Host', preferredStances: ['sit', 'kneel'], canEscalatePosture: false, allowContact: false },
      { roleId: 'member-2', label: 'Member 2', preferredStances: ['sit', 'kneel'], canEscalatePosture: false, allowContact: false },
      { roleId: 'member-3', label: 'Member 3', preferredStances: ['sit', 'kneel'], canEscalatePosture: false, allowContact: false },
    ],
    expansionRoleTemplate: {
      roleId: 'member',
      label: 'Member',
      preferredStances: ['sit', 'kneel'],
      canEscalatePosture: false,
      allowContact: false,
    },
    constraints: [],
    handGrips: [],
    gaze: [
      { roleId: 'host', targetRole: 'member-2', targetSocket: 'mouth', weight01: 0.65 },
      { roleId: 'member-2', targetRole: 'host', targetSocket: 'mouth', weight01: 0.65 },
      { roleId: 'member-3', targetRole: 'host', targetSocket: 'mouth', weight01: 0.65 },
    ],
  },
  {
    id: 'base.tabletop-gathering',
    version: 1,
    label: 'Tabletop Gathering',
    category: 'group',
    adultOnly: false,
    minActors: 2,
    maxActors: null,
    furniture: { kind: 'table', optional: false },
    roles: [
      { roleId: 'host', label: 'Host', preferredStances: ['stand', 'sit'], canEscalatePosture: false, allowContact: false },
      { roleId: 'guest-2', label: 'Guest 2', preferredStances: ['stand', 'sit'], canEscalatePosture: false, allowContact: false },
    ],
    expansionRoleTemplate: {
      roleId: 'guest',
      label: 'Guest',
      preferredStances: ['stand', 'sit'],
      canEscalatePosture: false,
      allowContact: false,
    },
    constraints: [],
    handGrips: [],
    gaze: [
      { roleId: 'host', targetRole: 'guest-2', targetSocket: 'mouth', weight01: 0.7 },
      { roleId: 'guest-2', targetRole: 'host', targetSocket: 'mouth', weight01: 0.7 },
    ],
  },
  {
    id: 'base.crowd-mingle',
    version: 1,
    label: 'Crowd Mingle',
    category: 'group',
    adultOnly: false,
    minActors: 3,
    maxActors: null,
    furniture: { kind: 'none', optional: true },
    roles: [
      { roleId: 'mingle-1', label: 'Guest 1', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
      { roleId: 'mingle-2', label: 'Guest 2', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
      { roleId: 'mingle-3', label: 'Guest 3', preferredStances: ['stand'], canEscalatePosture: false, allowContact: false },
    ],
    expansionRoleTemplate: {
      roleId: 'mingle',
      label: 'Guest',
      preferredStances: ['stand'],
      canEscalatePosture: false,
      allowContact: false,
    },
    constraints: [],
    handGrips: [],
    gaze: [
      { roleId: 'mingle-1', targetRole: 'mingle-2', targetSocket: 'mouth', weight01: 0.6 },
      { roleId: 'mingle-2', targetRole: 'mingle-1', targetSocket: 'mouth', weight01: 0.6 },
      { roleId: 'mingle-3', targetRole: 'mingle-1', targetSocket: 'mouth', weight01: 0.6 },
    ],
    rhythm: {
      id: 'mingle-ambient',
      waveform: 'breath',
      bpm: 13,
      phaseOffset01: 0.25,
      targets: [
        { roleId: 'mingle-1', channel: 'sway_x', amplitude: 0.01 },
        { roleId: 'mingle-2', channel: 'sway_x', amplitude: -0.01 },
      ],
    },
  },
]);

/** Register the built-in Base platonic `ActivityGraph` pack on the given registry. */
export function registerPlatonicActivityGraphs(registry: ChoreographyRegistry = defaultChoreographyRegistry): void {
  for (const graph of PLATONIC_ACTIVITY_GRAPHS) {
    registry.register(graph, 'base');
  }
}

// Populate the default singleton registry immediately on module load.
registerPlatonicActivityGraphs(defaultChoreographyRegistry);
