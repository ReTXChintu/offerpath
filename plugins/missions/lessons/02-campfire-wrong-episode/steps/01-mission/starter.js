function makeButtons(episodes, play) {
  var buttons = [];
  for (var i = 0; i < episodes.length; i++) {
    var episode = episodes[i];
    buttons.push({
      label: 'Episode ' + (i + 1),
      press: function () {
        return play(episode, i + 1);
      },
    });
  }
  return buttons;
}
