// Chooses the API: the in-browser fake in mock mode, the real back end otherwise.
import { IS_MOCK } from '../config';
import { createMockApi } from '../mock/mockApi';
import { createHttpApi } from './http';
import type { Api } from './types';

// The API is created the first time it is needed, then reused.
let instance: Api | null = null;

export function getApi(): Api {
  if (!instance) {
    if (IS_MOCK) {
      instance = createMockApi();
    } else {
      instance = createHttpApi();
    }
  }
  return instance;
}

export type { Api };
