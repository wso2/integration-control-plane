import { describe, expect, it } from 'vitest';
import { matchRoutes, type RouteObject } from 'react-router';
import routes from './config/routes';
import * as paths from './paths';

const linkHelpers = Object.entries(paths).filter(([name, value]) => typeof value === 'function' && !name.endsWith('ApiUrl')) as [string, (...args: string[]) => string][];

describe('in-app links', () => {
  // Arguments contain a space so that handler encoding is exercised too.
  it.each(linkHelpers)('%s matches a route', (name, helper) => {
    const url = helper(...Array.from({ length: helper.length }, (_, i) => `arg${i} x`));
    const matches = matchRoutes(routes as RouteObject[], url.split(/[?#]/)[0]);
    expect(matches?.at(-1)?.route.path, `${name} -> ${url}`).not.toBe('*');
  });
});
