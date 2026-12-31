/**
 * Service worker setup tests
 *
 * @package
 */

import { syncServiceWorker } from '../../src/utils/service-worker';

const url =
	'https://example.com/wp-admin/admin-ajax.php?action=press_this_service_worker';
const scope = '/wp-admin/press-this.php';

describe( 'syncServiceWorker', () => {
	let container;

	beforeEach( () => {
		container = {
			register: vi.fn( () => Promise.resolve() ),
			getRegistration: vi.fn( () => Promise.resolve() ),
		};
		vi.stubGlobal( 'navigator', {
			standalone: true,
			serviceWorker: container,
		} );
	} );

	afterEach( () => {
		vi.unstubAllGlobals();
	} );

	test( 'registers the worker in an installed app', async () => {
		await syncServiceWorker( { enabled: true, url, scope } );

		expect( container.register ).toHaveBeenCalledWith( url, { scope } );
	} );

	test( 'checks for a new version of an active worker', async () => {
		const update = vi.fn();
		container.register.mockResolvedValue( { active: {}, update } );

		await syncServiceWorker( { enabled: true, url, scope } );

		expect( update ).toHaveBeenCalled();
	} );

	test( 'does not register the worker in a normal browser tab', async () => {
		window.navigator.standalone = false;

		await syncServiceWorker( { enabled: true, url, scope } );

		expect( container.register ).not.toHaveBeenCalled();
	} );

	test( 'removes the worker when web app support is off', async () => {
		const unregister = vi.fn();
		container.getRegistration.mockResolvedValue( {
			active: { scriptURL: url },
			unregister,
		} );

		await syncServiceWorker( { enabled: false, url, scope } );

		expect( unregister ).toHaveBeenCalled();
		expect( container.register ).not.toHaveBeenCalled();
	} );

	test( 'deletes only its own stored copies when web app support is off', async () => {
		const caches = {
			keys: vi.fn( async () => [ 'press-this:/a:1', 'press-this:/b:1' ] ),
			delete: vi.fn(),
		};
		vi.stubGlobal( 'caches', caches );

		await syncServiceWorker( {
			enabled: false,
			url,
			scope,
			cachePrefix: 'press-this:/a:',
		} );

		expect( caches.delete.mock.calls ).toEqual( [ [ 'press-this:/a:1' ] ] );
	} );

	test( "leaves another plugin's worker alone", async () => {
		const unregister = vi.fn();
		container.getRegistration.mockResolvedValue( {
			active: { scriptURL: 'https://example.com/other-sw.js' },
			unregister,
		} );

		await syncServiceWorker( { enabled: false, url, scope } );

		expect( unregister ).not.toHaveBeenCalled();
	} );

	test( 'does not reject when registration fails', async () => {
		container.register.mockRejectedValue( new Error( 'blocked' ) );

		await expect(
			syncServiceWorker( { enabled: true, url, scope } )
		).resolves.toBeUndefined();
	} );

	test( 'does nothing without browser support or settings', async () => {
		await syncServiceWorker( undefined );
		window.navigator.serviceWorker = undefined;

		await expect(
			syncServiceWorker( { enabled: true, url, scope } )
		).resolves.toBeUndefined();
	} );
} );
