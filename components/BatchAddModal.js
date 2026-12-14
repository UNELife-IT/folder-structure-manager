'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { parseBatchInput, buildPreview, listFolders } from './batchFolders';

const PLACEHOLDER = `One folder per line. Use / or indentation to nest:

Clients/Acme/2026
Projects
  Website Redesign
    Designs
    Copy
  - Annual Report`;

const STATUS = {
  new: { label: 'new', color: 'var(--accent-green)', bg: 'rgba(34,197,94,0.12)' },
  exists: { label: 'exists', color: 'var(--text-muted)', bg: 'var(--bg-primary)' },
  conflict: { label: 'skipped: file has this name', color: 'var(--accent-orange)', bg: 'rgba(245,158,11,0.1)' },
  invalid: { label: 'invalid name', color: '#f87171', bg: 'rgba(239,68,68,0.12)' },
};

function PreviewNode({ node, depth }) {
  const s = STATUS[node.status];
  return (
    <>
      <div style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        padding: '3px 0', paddingLeft: depth * 18,
        fontSize: '0.85rem',
        color: node.status === 'new' ? 'var(--text-primary)' : 'var(--text-secondary)',
      }}>
        <span>📁</span>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.name}</span>
        <span style={{
          fontSize: '0.68rem', color: s.color, background: s.bg,
          padding: '1px 6px', borderRadius: '10px', flexShrink: 0,
        }}>
          {s.label}
        </span>
      </div>
      {node.children.map((c, i) => <PreviewNode key={i} node={c} depth={depth + 1} />)}
    </>
  );
}

export default function BatchAddModal({ structure, initialTargetPath = [], onApply, onClose }) {
  const [text, setText] = useState('');
  const folders = useMemo(() => listFolders(structure), [structure]);
  const [targetKey, setTargetKey] = useState(initialTargetPath.join('.'));
  const textareaRef = useRef(null);

  const target = folders.find(f => f.path.join('.') === targetKey) || folders[0];

  const targetNode = useMemo(() => {
    let node = structure;
    for (const idx of target?.path || []) node = node?.children?.[idx];
    return node;
  }, [structure, target]);

  const { plan, errors } = useMemo(() => parseBatchInput(text), [text]);
  const { preview, counts } = useMemo(
    () => buildPreview(plan, targetNode?.children || []),
    [plan, targetNode]
  );

  const canApply = counts.new > 0 && errors.length === 0;

  const apply = () => {
    if (!canApply) return;
    onApply(target.path, plan);
  };

  useEffect(() => {
    textareaRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const btn = {
    padding: '8px 18px', borderRadius: 'var(--radius-sm)',
    fontSize: '0.88rem', cursor: 'pointer', fontWeight: 500,
    border: '1px solid var(--border-color)',
  };

  return (
    <div
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '24px',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-add-title"
        style={{
          width: '100%', maxWidth: '960px', maxHeight: '100%',
          display: 'flex', flexDirection: 'column',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius)',
          boxShadow: 'var(--shadow-lg)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          padding: '16px 20px', borderBottom: '1px solid var(--border-color)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <h2 id="batch-add-title" style={{ fontSize: '1.05rem', fontWeight: 600 }}>
            📂 Batch Add Folders
          </h2>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.1rem', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>

        {/* Target picker */}
        <div style={{
          padding: '12px 20px', borderBottom: '1px solid var(--border-color)',
          display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
        }}>
          <label htmlFor="batch-target" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Add into
          </label>
          <select
            id="batch-target"
            value={target?.path.join('.') ?? ''}
            onChange={(e) => setTargetKey(e.target.value)}
            style={{
              flex: 1, minWidth: '220px', padding: '7px 10px',
              background: 'var(--bg-primary)', color: 'var(--text-primary)',
              border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
            }}
          >
            {folders.map(f => (
              <option key={f.path.join('.')} value={f.path.join('.')}>{f.label}</option>
            ))}
          </select>
        </div>

        {/* Body: input + preview */}
        <div style={{
          flex: 1, minHeight: 0, display: 'flex', flexWrap: 'wrap',
          overflow: 'auto',
        }}>
          <div style={{ flex: '1 1 360px', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label htmlFor="batch-input" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
              Folders
            </label>
            <textarea
              id="batch-input"
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); apply(); return; }
                // Let Tab indent instead of leaving the textarea
                if (e.key === 'Tab' && !e.shiftKey) {
                  e.preventDefault();
                  const el = e.target;
                  const { selectionStart: s, selectionEnd: end } = el;
                  const next = text.slice(0, s) + '  ' + text.slice(end);
                  setText(next);
                  requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2; });
                }
              }}
              placeholder={PLACEHOLDER}
              spellCheck={false}
              style={{
                flex: 1, minHeight: '300px', resize: 'vertical',
                padding: '12px', lineHeight: 1.6,
                fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
                fontSize: '0.85rem',
                background: 'var(--bg-primary)', color: 'var(--text-primary)',
                border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)',
                outline: 'none',
              }}
              onFocus={(e) => e.target.style.borderColor = 'var(--accent-green)'}
              onBlur={(e) => e.target.style.borderColor = 'var(--border-color)'}
            />
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Nest with <code>/</code> or by indenting (Tab or spaces). Bullets (- * •) are ignored, so you can paste lists.
              Folders that already exist are reused, not duplicated.
            </p>
          </div>

          <div style={{
            flex: '1 1 360px', padding: '16px 20px',
            borderLeft: '1px solid var(--border-color)',
            display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0,
          }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
              Preview
            </span>
            <div style={{
              flex: 1, minHeight: '300px', maxHeight: '50vh', overflow: 'auto',
              padding: '10px 12px',
              background: 'var(--bg-primary)', border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-sm)',
            }}>
              {preview.length === 0 ? (
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Type or paste folder names to see what will be added.
                </p>
              ) : (
                <>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
                    📂 {target?.label}
                  </div>
                  {preview.map((n, i) => <PreviewNode key={i} node={n} depth={1} />)}
                </>
              )}
            </div>
            {errors.length > 0 && (
              <div role="alert" style={{
                padding: '8px 12px', fontSize: '0.8rem',
                background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)',
                borderRadius: 'var(--radius-sm)', color: '#f87171',
                maxHeight: '120px', overflow: 'auto',
              }}>
                {errors.map((e, i) => (
                  <div key={i}>Line {e.line}: “{e.name}” — {e.message}</div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{
          padding: '14px 20px', borderTop: '1px solid var(--border-color)',
          display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap',
        }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', flex: 1 }}>
            {counts.new} new folder{counts.new === 1 ? '' : 's'}
            {counts.exists > 0 && ` · ${counts.exists} already exist`}
            {counts.conflict > 0 && ` · ${counts.conflict} skipped`}
          </span>
          <button onClick={onClose} style={{ ...btn, background: 'var(--bg-tertiary)', color: 'var(--text-primary)' }}>
            Cancel
          </button>
          <button
            onClick={apply}
            disabled={!canApply}
            title="Ctrl/⌘ + Enter"
            style={{
              ...btn, border: 'none', color: '#fff', fontWeight: 600,
              background: 'var(--gradient-primary)',
              opacity: canApply ? 1 : 0.35,
              cursor: canApply ? 'pointer' : 'default',
            }}
          >
            Add {counts.new > 0 ? counts.new : ''} folder{counts.new === 1 ? '' : 's'} & save
          </button>
        </div>
      </div>
    </div>
  );
}
