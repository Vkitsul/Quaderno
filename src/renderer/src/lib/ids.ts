import { customAlphabet } from 'nanoid'

/** Identificatori brevi e sicuri come nomi di file. */
export const newId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 16)
