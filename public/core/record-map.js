// Identifier dictionaries contain records only in their own properties.
export const ownEntry=(map,key)=>map&&Object.hasOwn(map,key)?map[key]:undefined;
