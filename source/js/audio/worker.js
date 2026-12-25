// Makes sounds away from the page. Gets a name, answers with { id, channels }.
import { makeNow } from './render.js';

onmessage = ({ data: id }) => {
  let channels = null;
  try {
    channels = makeNow(id);
  } catch {
    // Not enough memory for this one. The game goes on without it.
  }
  postMessage({ id, channels }, channels ? channels.map((c) => c.buffer) : []);
};
