/** What can stand behind an island's yard (stage-8 #343). Each has its drawing in the 3D scene's `landmarks.ts`. */
export const LANDMARKS = ['campus', 'gate', 'lab', 'workshop', 'college', 'shed', 'office'] as const;
export type Landmark = (typeof LANDMARKS)[number];
