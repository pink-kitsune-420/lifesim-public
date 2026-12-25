// What something growing looks like, wild or in a bed, as data every view can draw.

/** `head` is many tiny flowers in one flat top, `leaf` is all leaves, `cap` a mushroom, `berry` fruit on a bush. */
export type PlantForm = 'daisy' | 'cup' | 'bell' | 'spike' | 'puff' | 'star' | 'head' | 'leaf' | 'cap' | 'berry';
export interface PlantLook {
  form: PlantForm;
  /** Across one flower, and from the ground to the top of it, in metres. A little larger than life. */
  w: number;
  h: number;
  /** Any of these colours. */
  petals: readonly string[];
  /** The middle of a flower, the stem of a mushroom. */
  eye: string;
  /** How many stand together. */
  n: number;
}
