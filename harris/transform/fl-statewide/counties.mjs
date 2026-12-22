// Stub. transform.mjs in this folder is the Florida statewide transform, saved here only because the Harris
// County transform imports its owner-name parser (owner, isMask). Its Florida county table is not part of
// the Harris code and is not saved here; the Florida main path throws if it is reached.
export function byCoNo() { throw new Error('the Florida county table is not saved in harris/'); }
