/**
 * Press This service worker.
 *
 * Opens the editor from a copy stored on the device, so that an installed app
 * doesn't wait on its splash screen for the network. The copy has no post or
 * user data. The editor gets that from the site once it is open.
 *
 * Without a stored copy, the page loads from the server. If that takes too long,
 * a "can't connect" page is shown instead.
 *
 * Served by press_this_ajax_service_worker(), which defines `pressThisWorker`
 * ( { path, timeout, offlineHtml, cachePrefix, shell } ) above this code. `shell`
 * is { url, version, assets }, or null if the editor may not be stored.
 */
/* global self, caches, pressThisWorker */

const { shell } = pressThisWorker;
const cacheName = shell && pressThisWorker.cachePrefix + shell.version;

self.addEventListener( 'install', ( event ) => event.waitUntil( install() ) );
self.addEventListener( 'activate', ( event ) =>
	event.waitUntil( deleteOldCaches() )
);

self.addEventListener( 'fetch', ( event ) => {
	const { request } = event;

	if ( shell?.assets.includes( request.url ) && 'GET' === request.method ) {
		event.respondWith( loadAsset( request ) );
		return;
	}

	if ( 'navigate' !== request.mode || 'GET' !== request.method ) {
		return;
	}

	const url = new URL( request.url );

	// The bookmarklet's popup (pm=1) talks to the page that opened it, so a
	// fallback page would only get in its way.
	if (
		url.pathname !== pressThisWorker.path ||
		'1' === url.searchParams.get( 'pm' )
	) {
		return;
	}

	// Links shared to the app only have these. Anything else needs the server.
	const canUseShell =
		shell &&
		[ ...url.searchParams.keys() ].every( ( key ) =>
			[ 'u', 't' ].includes( key )
		);

	if ( canUseShell ) {
		event.respondWith( loadShell( event ) );
		return;
	}

	// A retry comes from the fallback page, which stays usable while it waits.
	// Leave out the time limit so that slow connections can still get through.
	const isRetry = url.searchParams.has( 'pt_retry' );

	event.respondWith( loadPage( request, ! isRetry ) );
} );

/**
 * Store the editor, then take over from the previous worker.
 */
async function install() {
	if ( shell ) {
		try {
			await storeShell();
		} catch ( error ) {
			// Keep the previous worker if it has a working copy. The browser tries
			// this again on a later launch.
			if ( ( await getCacheNames() ).length ) {
				throw error;
			}
		}
	}

	await self.skipWaiting();
}

/**
 * Get the names of all caches that belong to this site's Press This.
 *
 * @return {Promise<string[]>} Cache names.
 */
async function getCacheNames() {
	return ( await caches.keys() ).filter( ( name ) =>
		name.startsWith( pressThisWorker.cachePrefix )
	);
}

/**
 * Delete copies of the editor that this worker doesn't use.
 */
async function deleteOldCaches() {
	await Promise.all(
		( await getCacheNames() )
			.filter( ( name ) => name !== cacheName )
			.map( ( name ) => caches.delete( name ) )
	);
}

/**
 * Get the stored editor page.
 *
 * @return {Promise<Response|undefined>} Response, if there is one.
 */
function getStoredShell() {
	return caches.match( shell.url, { cacheName, ignoreVary: true } );
}

/**
 * Store the editor page and its files.
 *
 * The page goes in last, so if it is there, so is everything it needs.
 */
async function storeShell() {
	if ( await getStoredShell() ) {
		return;
	}

	const page = await fetch( shell.url, { cache: 'no-store' } );

	if (
		! page.ok ||
		page.headers.get( 'X-Press-This-Shell' ) !== shell.version
	) {
		throw new Error( 'Unexpected app shell' );
	}

	const cache = await caches.open( cacheName );

	await cache.addAll( shell.assets );
	await cache.put( shell.url, page );
}

/**
 * Open the editor from the stored copy, or load the page if there is none.
 *
 * @param {FetchEvent} event Page load.
 * @return {Promise<Response>} Response to show.
 */
async function loadShell( event ) {
	const stored = await getStoredShell();

	if ( stored ) {
		return stored;
	}

	const response = await loadPage( event.request, true );

	if ( response.ok ) {
		// Storing it didn't work when the worker was installed. Try again.
		event.waitUntil( storeShell().catch( () => {} ) );
	}

	return response;
}

/**
 * Load one of the editor's files, from the device if possible.
 *
 * @param {Request} request File request.
 * @return {Promise<Response>} Response.
 */
async function loadAsset( request ) {
	return (
		( await caches.match( request.url, {
			cacheName,
			ignoreVary: true,
		} ) ) || fetch( request )
	);
}

/**
 * Load the page from the network, or fall back to the offline page.
 *
 * @param {Request} request   Page request.
 * @param {boolean} limitTime Whether to give up after the time limit.
 * @return {Promise<Response>} Response to show.
 */
async function loadPage( request, limitTime ) {
	let timer;
	const attempts = [ fetchPage( request, limitTime ) ];

	if ( limitTime ) {
		attempts.push(
			new Promise( ( resolve, reject ) => {
				timer = setTimeout( reject, pressThisWorker.timeout );
			} )
		);
	}

	try {
		return await Promise.race( attempts );
	} catch ( error ) {
		return new Response( pressThisWorker.offlineHtml, {
			status: 503,
			headers: {
				'Content-Type': 'text/html; charset=utf-8',
				'Cache-Control': 'no-store',
			},
		} );
	} finally {
		clearTimeout( timer );
	}
}

/**
 * Fetch the page.
 *
 * @param {Request} request   Page request.
 * @param {boolean} wholePage Whether to wait for the whole page, so that the
 *                            time limit also covers a connection that stalls
 *                            partway through.
 * @return {Promise<Response>} Network response.
 */
async function fetchPage( request, wholePage ) {
	const response = await fetch( request );

	// Redirects, such as to the login page, have to be passed on untouched.
	if ( ! wholePage || 'basic' !== response.type || ! response.body ) {
		return response;
	}

	return new Response( await response.blob(), {
		status: response.status,
		statusText: response.statusText,
		headers: response.headers,
	} );
}
