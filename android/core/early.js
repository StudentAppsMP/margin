// What the page asks before the core is ready waits here.
var waiting = [], pageAsks = (json) => { waiting.push(json); };
