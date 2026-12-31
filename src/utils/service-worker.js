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
 * The worker shows a retry page when an installed app can't reach the site.
 * It is only added when running as an installed app. When web app support is
 * turned off, a worker added earlier is removed.
 *
 * @param {Object}  config         Service worker settings from PHP.
 * @param {boolean} config.enabled Whether web app support is enabled.
 * @param {string}  config.url     Service worker script URL.
 * @param {string}  config.scope   Path the service worker applies to.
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
				await container.register( config.url, {
					scope: config.scope,
				} );
			}
			return;
		}

		// Another plugin's worker may cover this page, so check whose it is.
		const registration = await container.getRegistration( config.scope );
		const worker =
			registration?.active ||
			registration?.waiting ||
			registration?.installing;

		if ( worker?.scriptURL === config.url ) {
			await registration.unregister();
		}
	} catch {
		// Press This works without the worker.
	}
}
