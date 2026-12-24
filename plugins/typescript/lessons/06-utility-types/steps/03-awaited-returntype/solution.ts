async function loadProfile(id: number) {
  return { id, name: 'Asha', skills: ['TypeScript', 'React'] };
}

type Profile = Awaited<ReturnType<typeof loadProfile>>;

function skillCount(profile: Profile): number {
  return profile.skills.length;
}
