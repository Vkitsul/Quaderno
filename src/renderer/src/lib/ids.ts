import { customAlphabet } from 'nanoid'

/** Short identifiers, safe as file names. */
export const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 16)
