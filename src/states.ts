// California's files are at counties/, as they always were; each other state's are in its own folder, like nv/counties/.
export const HOME = 'ca'
export const STATES = ['ca', 'nv', 'az']
export const folder = (state: string) => state === HOME ? 'counties' : `${state}/counties`
