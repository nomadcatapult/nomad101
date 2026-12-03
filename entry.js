'use strict';

// Named catalogue routes remain independently addressable for reading and print.
if (!location.hash) {
  const table = new URL(location.protocol === 'file:' ? 'expedition/table/index.html' : 'expedition/table/', location.href);
  table.search = location.search;
  location.replace(table.href);
}
