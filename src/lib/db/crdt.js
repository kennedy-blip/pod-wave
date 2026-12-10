/**
 * Hybrid Logical Clock (HLC) + Last-Writer-Wins (LWW) per-field registers
 * for deterministic offline-first episode position & played-state merging.
 */

export function createHlc(nodeId = 'local') {
  let pt = 0;
  let lc = 0;
  return {
    now() {
      const phys = Date.now();
      if (phys > pt) {
        pt = phys;
        lc = 0;
      } else {
        lc += 1;
      }
      return { pt, lc, nodeId };
    },
    receive(remote) {
      if (!remote) return this.now();
      const phys = Date.now();
      if (phys > pt && phys > remote.pt) {
        pt = phys;
        lc = 0;
      } else if (pt === remote.pt) {
        lc = Math.max(lc, remote.lc) + 1;
      } else if (remote.pt > pt) {
        pt = remote.pt;
        lc = remote.lc + 1;
      } else {
        lc += 1;
      }
      return { pt, lc, nodeId };
    },
  };
}

export function compareHlc(a, b) {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  if (a.pt !== b.pt) return a.pt - b.pt;
  if (a.lc !== b.lc) return a.lc - b.lc;
  return String(a.nodeId || '').localeCompare(String(b.nodeId || ''));
}

export function lwwSet(value, hlc) {
  return { value, hlc };
}

export function lwwMerge(localReg, remoteReg) {
  if (!localReg) return remoteReg;
  if (!remoteReg) return localReg;
  return compareHlc(remoteReg.hlc, localReg.hlc) > 0 ? remoteReg : localReg;
}
