/**
 * Service worker setup.
 *
 * @package
 */

/**
 * Internal dependencies
 */
import { isStandaloneMode } from './standalone';

/**
 * Keep the service worker in line with the site's web app setting.
 *
 * The worker lets an installed app open without waiting for the network. It is
 * only added when running as an installed app. When web app support is turned
 * off, a worker added earlier is removed.
 *
 * @param {Object}  config             Service worker settings from PHP.
 * @param {boolean} config.enabled     Whether web app support is enabled.
 * @param {string}  config.url         Service worker script URL.
 * @param {string}  config.scope       Path the service worker applies to.
 * @param {string}  config.cachePrefix Start of the names of the worker's caches.
 * @return {Promise<void>} Resolves when done. Never rejects.
 */
export async function syncServiceWorker( config ) {
	const container = window.navigator.serviceWorker;

	if ( ! config?.url || ! container ) {
		return;
	}

	try {
		if ( config.enabled ) {
			if ( isStandaloneMode() ) {
				const registration = await container.register( config.url, {
					scope: config.scope,
				} );

				// The browser puts off its own check for a new version, by a lot after
				// failures such as being logged out. Installed apps rarely stay open
				// for long enough.
				if ( registration?.active ) {
					await registration.update();
				}
			}
			return;
		}

		await removeServiceWorker( config );
	} catch {
		// Press This works without the worker.
	}
}

/**
 * Remove the service worker and the copy of the editor it stored.
 *
 * @param {Object} config Service worker settings from PHP.
 * @return {Promise<void>} Resolves when done. Never rejects.
 */
export async function removeServiceWorker( config ) {
	try {
		const container = window.navigator.serviceWorker;

		// Another plugin's worker may cover this page, so check whose it is.
		const registration = await container.getRegistration( config.scope );
		const worker =
			registration?.active ||
			registration?.waiting ||
			registration?.installing;

		if ( worker?.scriptURL === config.url ) {
			await registration.unregister();
		}

		const names = await window.caches.keys();
		await Promise.all(
			names
				.filter( ( name ) => name.startsWith( config.cachePrefix ) )
				.map( ( name ) => window.caches.delete( name ) )
		);
	} catch {
		// Nothing depends on this having worked.
	}
}
