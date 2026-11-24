import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { DocumentView } from '../../types/cad';
import { RecordTree } from './RecordInspector';

it("lists the native feature tree with each node's dependencies and each sketch's constraints and degrees of freedom (council C13)", () => {
  const doc: DocumentView = {
    id: 'bracket', revision: 2, material: null, inspection: null, recordOperation: null,
    features: [{ id: 'b1', type: 'sketch_rectangle' }, { id: 'b2', type: 'extrude' }],
    tree: [
      { name: 'b1', type: 'Sketcher::SketchObject', depends_on: [], constraints: 12, dof: 0 },
      { name: 'b2', type: 'PartDesign::Pad', depends_on: ['b1'] },
    ],
  };
  const html = renderToStaticMarkup(<RecordTree doc={doc} />);
  expect(html).toContain('PartDesign::Pad');
  expect(html).toContain('← b1');
  expect(html).toContain('12 constraints, 0 degrees of freedom');
});
