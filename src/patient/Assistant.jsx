// src/patient/Assistant.jsx — the grounded Knowledge Assistant (Learn → Ask).
// The document library now has its own "Materials" section in the Learn hub, so
// this is just the RAG chat. Same-origin calls to the Netlify functions.

import Chat from '../components/Chat';

export default function Assistant() {
  return (
    <div className="sub-sec assistant-tab">
      <Chat />
    </div>
  );
}
