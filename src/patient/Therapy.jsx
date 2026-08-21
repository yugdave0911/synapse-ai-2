// src/patient/Therapy.jsx — immunotherapies reference (accordion list)
import Accordion from './Accordion';
import { therapies } from './data/medical';

export default function Therapy() {
  if (!therapies.length) {
    return (
      <div className="sub-sec">
        <div className="empty-state">
          <i className="ti ti-pill" />
          <div className="empty-h">No therapy guides yet</div>
          <p>Your care team hasn't added any treatment references. Ask them about anything you're prescribed.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="sub-sec">
      <div id="therapy-list">
        {therapies.map((t, i) => (
          <Accordion key={i} header={<span>{t.name}</span>}>
            <div className="acc-row"><span className="arl">Class</span><span className="arv">{t.type}</span></div>
            <div className="acc-row"><span className="arl">Dose</span><span className="arv">{t.dose}</span></div>
            <div className="acc-row"><span className="arl">Frequency</span><span className="arv">{t.freq}</span></div>
            <div style={{ margin: '10px 0 5px', fontSize: 'var(--fs-1)', color: 'var(--text2)', fontWeight: 600 }}>
              Side effects
            </div>
            {t.sides.map((s, j) => <span key={j} className="sc">{s}</span>)}
            <div className="note-box">{t.note}</div>
          </Accordion>
        ))}
      </div>
    </div>
  );
}
