function makeButtons(episodes, play) {
  return episodes.map((episode, i) => ({
    label: 'Episode ' + (i + 1),
    press: () => play(episode, i + 1),
  }));
}
