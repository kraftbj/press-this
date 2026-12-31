/**
 * Press This service worker.
 *
 * Shows a "can't connect" page when Press This doesn't load in time. Without
 * it, an installed app waits on its splash screen for as long as the network
 * takes to answer.
 *
 * Only page loads of Press This are handled, and nothing is cached. The server
 * always gets the first chance to respond.
 *
 * Served by press_this_ajax_service_worker(), which defines `pressThisWorker`
 * ( { path, timeout, offlineHtml } ) above this code.
 */
/* global self, pressThisWorker */

self.addEventListener( 'install', () => self.skipWaiting() );

self.addEventListener( 'fetch', ( event ) => {
	const { request } = event;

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

	// A retry comes from the fallback page, which stays usable while it waits.
	// Leave out the time limit so that slow connections can still get through.
	const isRetry = url.searchParams.has( 'pt_retry' );

	event.respondWith( loadPage( request, ! isRetry ) );
} );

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
