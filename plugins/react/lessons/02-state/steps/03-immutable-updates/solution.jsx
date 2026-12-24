import { useState } from 'react';

export default function SkillList() {
  const [skills, setSkills] = useState(['React', 'Node.js']);
  const [draft, setDraft] = useState('');

  function add() {
    const skill = draft.trim();
    if (skill && !skills.includes(skill)) setSkills([...skills, skill]);
    setDraft('');
  }

  function remove(skill) {
    setSkills(skills.filter((s) => s !== skill));
  }

  return (
    <div>
      <ul>
        {skills.map((s) => (
          <li key={s}>
            {s} <button onClick={() => remove(s)}>Remove {s}</button>
          </li>
        ))}
      </ul>
      <input aria-label="New skill" value={draft} onChange={(e) => setDraft(e.target.value)} />
      <button onClick={add}>Add</button>
    </div>
  );
}
