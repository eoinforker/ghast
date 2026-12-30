import { useRef } from 'react';
import { useLayer } from './dialog';

/**
 * Every key Ghast answers to, on one sheet: asked for with ?, as in Linear. Two columns of plain rows, the keys said in
 * grey at the right; nothing to learn before using the app, everything findable once it is wanted.
 */
export function Keys({ mac, web, onClose }: { mac: boolean; web: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, onClose);
  const m = mac ? '⌘' : 'Ctrl ';
  const groups: [string, [string, string][]][] = [
    ['Anywhere', [
      ['Go to or do', `${m}K`], ['Search this collection', `${m}F`], ['Settings', `${m},`],
      ['The library', 'G then L'], ['The collection', 'G then P'], ['Explore', 'G then R'],
      ['A view of the collection', '1 to 4'], ['Undo, and do again', `${m}Z, ${mac ? '⇧⌘Z' : 'Ctrl Y'}`],
      ...(web ? [] : [['Keep what is on the screen', mac ? 'Tap ⌘ twice' : 'Tap Ctrl twice'] as [string, string]]),
      ['These keys', '?'],
    ]],
    ['In a grid', [
      ['Move', 'Arrows'], ['Open', 'Enter'], ['Write a note', 'W'], ['Quick look', 'Space'], ['Choose several', `${m}click, ⇧click`],
      ['Choose everything', `${m}A`], ['Delete', mac ? '⌫' : 'Delete'], ['Let go of a choice', 'Esc'],
    ]],
    ['On an item’s page', [
      ['The one before, the one after', '← →'], ['Frame for sharing', 'E'], ...(web ? [] : [['Crop', 'C'] as [string, string]]), ['Back', 'Esc'],
    ]],
    ['In Slides', [
      ['The slide before, the slide after', '← →'], ['Speaker notes', 'N'], ['Back to the grid', 'Esc'],
    ]],
  ];
  return (
    <div className="scrim keys-scrim" onMouseDown={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal aria-label="Keys" className="keys" onMouseDown={e => e.stopPropagation()}>
        <h2>Keys</h2>
        <div className="keys-cols">
          {groups.map(([title, rows]) => (
            <section key={title}>
              <h3>{title}</h3>
              <dl>{rows.map(([what, key]) => <div key={what}><dt>{what}</dt><dd>{key}</dd></div>)}</dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
