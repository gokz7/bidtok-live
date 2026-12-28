// Tiny in-process event bus: lets "a lot was created / went live" reach Genie alerts without the modules importing each other.
import { EventEmitter } from 'node:events';
export const bus = new EventEmitter();
bus.setMaxListeners(20);
