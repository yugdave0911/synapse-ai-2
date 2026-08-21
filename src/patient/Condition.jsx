// src/patient/Condition.jsx — conditions reference (accordion list)
import Accordion from './Accordion';
import { conditions } from './data/medical';

export default function Condition() {
  if (!conditions.length) {
    return (
      <div className="sub-sec">
        <div className="empty-state">
          <i className="ti ti-stethoscope" />
          <div className="empty-h">No condition guides yet</div>
          <p>Your care team hasn't added any condition explainers. When they do, they'll appear here.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="sub-sec">
      <div id="condition-list">
        {conditions.map((c, i) => (
          <Accordion
            key={i}
            header={
              <span>
                <span className={`acc-tag ${c.tagClass}`}>{c.tag}</span> {c.name}
              </span>
            }
          >
            <p style={{ marginBottom: 10, color: 'var(--text)' }}>{c.desc}</p>
            <div className="acc-row"><span className="arl">Types</span><span className="arv">{c.types}</span></div>
            <div className="acc-row"><span className="arl">Symptoms</span><span className="arv">{c.symptoms}</span></div>
            <div className="acc-row"><span className="arl">Course</span><span className="arv">{c.course}</span></div>
          </Accordion>
        ))}
      </div>
    </div>
  );
}
