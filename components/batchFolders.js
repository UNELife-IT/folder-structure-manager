// Pure helpers for the Batch Add Folders tool (no React).
//
// Input format, one folder per line:
//   - Slashes nest folders:            Clients/Acme/2026
//   - Indentation nests under the line above (tabs or spaces):
//       Clients
//         Acme
//         Globex
//   - Bullet markers ("-", "*", "•") at the start of a line are ignored,
//     so lists pasted from documents or emails work as-is.
//   - Blank lines are ignored.

const INVALID_CHARS = /[<>:"|?*\u0000-\u001F]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const BULLET = /^(?:[-*•▪◦‣]\s+)/;

export const genId = () => Math.random().toString(36).substr(2, 9);

const key = (name) => name.trim().toLowerCase();

// Returns an error message for an invalid folder name, or null if it is fine.
export function validateName(name) {
  if (!name) return 'Empty name';
  if (name === '.' || name === '..') return 'Name cannot be "." or ".."';
  const bad = name.match(INVALID_CHARS);
  if (bad) return `Contains a character not allowed in folder names: ${JSON.stringify(bad[0])}`;
  if (/[. ]$/.test(name)) return 'Cannot end with a dot or space';
  if (RESERVED.test(name)) return `"${name}" is a reserved name on Windows`;
  if (name.length > 255) return 'Longer than 255 characters';
  return null;
}

function indentWidth(ws) {
  let w = 0;
  for (const ch of ws) w += ch === '\t' ? 4 : 1;
  return w;
}

// Parse the textarea into a plan tree: { name, line, children: [] }.
// Duplicate names under the same parent are merged (case-insensitive).
export function parseBatchInput(text) {
  const root = { name: '', children: [] };
  const errors = [];
  // Stack of { indent, node } describing the most recent line at each depth.
  const stack = [];

  const findOrAdd = (parent, name, line) => {
    let child = parent.children.find(c => key(c.name) === key(name));
    if (!child) {
      child = { name, line, children: [] };
      parent.children.push(child);
    }
    return child;
  };

  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, i) => {
    const lineNo = i + 1;
    if (!raw.trim()) return;

    const ws = raw.match(/^[ \t]*/)[0];
    const indent = indentWidth(ws);
    const content = raw.slice(ws.length).replace(BULLET, '').trim();
    if (!content) return;

    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    let parent = stack.length ? stack[stack.length - 1].node : root;

    const segments = content.split(/[\/\\]/).map(s => s.trim()).filter(Boolean);
    if (segments.length === 0) return;

    for (const seg of segments) {
      const problem = validateName(seg);
      if (problem) errors.push({ line: lineNo, name: seg, message: problem });
      parent = findOrAdd(parent, seg, lineNo);
    }
    stack.push({ indent, node: parent });
  });

  return { plan: root.children, errors };
}

// Compare the plan against the existing children of the target folder.
// Each preview node gets status: 'new' | 'exists' | 'conflict' (a file has that name,
// so it and everything under it is skipped) | 'invalid' (name not allowed).
export function buildPreview(plan, existingChildren = []) {
  const counts = { new: 0, exists: 0, conflict: 0, invalid: 0 };

  // `blocked` is true below a name that clashes with a file: nothing there is created.
  const walk = (planNodes, existing, blocked) =>
    planNodes.map(p => {
      const match = existing ? existing.find(c => key(c.name) === key(p.name)) : undefined;
      let status;
      let nextExisting;
      if (blocked) {
        status = 'conflict';
        nextExisting = null;
      } else if (validateName(p.name)) {
        status = 'invalid';
        nextExisting = null;
      } else if (!match) {
        status = 'new';
        nextExisting = null;
      } else if (match.type === 'folder') {
        status = 'exists';
        nextExisting = match.children || [];
      } else {
        status = 'conflict';
        nextExisting = null;
      }
      counts[status]++;
      return {
        name: match && match.type === 'folder' ? match.name : p.name,
        status,
        line: p.line,
        children: walk(p.children, nextExisting, status === 'conflict'),
      };
    });

  return { preview: walk(plan, existingChildren, false), counts };
}

// Merge the plan into a deep copy of `structure` under the folder at `targetPath`
// (an array of child indexes, [] for the root). Existing folders are reused,
// never duplicated; names that clash with a file are skipped.
export function applyBatch(structure, targetPath, plan) {
  const root = JSON.parse(JSON.stringify(structure));
  let target = root;
  for (const idx of targetPath) {
    if (!target.children || !target.children[idx]) throw new Error('Target folder no longer exists');
    target = target.children[idx];
  }
  if (target.type && target.type !== 'folder') throw new Error('Target is not a folder');

  let created = 0;
  const merge = (parent, planNodes) => {
    if (!parent.children) parent.children = [];
    for (const p of planNodes) {
      let match = parent.children.find(c => key(c.name) === key(p.name));
      if (match && match.type !== 'folder') continue; // clashes with a file
      if (!match) {
        match = { id: genId(), name: p.name, type: 'folder', children: [] };
        parent.children.push(match);
        created++;
      }
      merge(match, p.children);
    }
  };
  merge(target, plan);
  return { structure: root, created };
}

// All folders in the structure as { path, label } for the "Add into" picker.
export function listFolders(structure) {
  const out = [];
  const walk = (node, path, labelParts) => {
    out.push({ path, label: labelParts.join(' / ') || node.name || 'Root' });
    (node.children || []).forEach((child, i) => {
      if (child.type === 'folder') walk(child, [...path, i], [...labelParts, child.name]);
    });
  };
  if (structure) walk(structure, [], [structure.name || 'Root']);
  return out;
}
