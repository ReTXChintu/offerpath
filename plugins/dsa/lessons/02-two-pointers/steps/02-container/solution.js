function maxArea(heights) {
  let left = 0;
  let right = heights.length - 1;
  let best = 0;
  while (left < right) {
    const h = Math.min(heights[left], heights[right]);
    best = Math.max(best, h * (right - left));
    // The shorter wall limits the area: move it and hope for a taller one.
    if (heights[left] < heights[right]) left++;
    else right--;
  }
  return best;
}
