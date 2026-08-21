// src/patient/Accordion.jsx — reusable expand/collapse row
import { useState } from 'react';

export default function Accordion({ header, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="acc-item">
      <div className="acc-head" onClick={() => setOpen((o) => !o)}>
        {header}
        <i
          className="ti ti-chevron-down arrow"
          style={{ transform: open ? 'rotate(180deg)' : '', transition: 'transform .2s' }}
        />
      </div>
      <div className={`acc-body ${open ? 'open' : ''}`}>{children}</div>
    </div>
  );
}
