/**
 * Hook for the data the app runs on.
 *
 * @package
 */

/**
 * WordPress dependencies
 */
import { useCallback, useEffect, useRef, useState } from '@wordpress/element';

/**
 * Internal dependencies
 */
import {
	removeServiceWorker,
	syncServiceWorker,
} from '../utils/service-worker';

/**
 * How long to connect before telling the user, in milliseconds.
 */
const NOTICE_DELAY = 6000;

/**
 * How long to wait for a response, in milliseconds. Long, because slow
 * connections should get through and the editor is usable in the meantime.
 */
const REQUEST_TIMEOUT = 45000;

/**
 * How long to wait before connecting again, in milliseconds.
 */
const RETRY_DELAY = 10000;

/**
 * Get the data that is there when the page opens.
 *
 * The app shell has no data about the shared page, so take that from the URL.
 *
 * @return {Object} Press This data.
 */
function getInitialData() {
	const data = window.pressThisData || {};

	if ( ! data.isShell ) {
		return data;
	}

	const params = new URL( window.location.href ).searchParams;
	const url = params.get( 'u' ) || '';

	return {
		...data,
		title: params.get( 't' ) || '',
		sourceUrl: /^https?:\/\//i.test( url ) ? url : '',
	};
}

/**
 * Give WordPress' own scripts the nonces that the app shell can't hold.
 *
 * @param {Object} appData     Press This data.
 * @param {Object} mediaNonces Nonces for the media library.
 */
function applyNonces( appData, mediaNonces ) {
	const { wp, _wpPluploadSettings: uploadSettings } = window;

	if ( wp?.apiFetch?.nonceMiddleware ) {
		wp.apiFetch.nonceMiddleware.nonce = appData.restNonce;
	}

	if ( window.wpApiSettings ) {
		window.wpApiSettings.nonce = appData.restNonce;
	}

	if ( uploadSettings?.defaults?.multipart_params ) {
		uploadSettings.defaults.multipart_params._wpnonce = mediaNonces.upload;
	}

	if ( wp?.media?.view?.settings ) {
		wp.media.view.settings.nonce = {
			sendToEditor: mediaNonces.sendToEditor,
			setAttachmentThumbnail: mediaNonces.setAttachmentThumbnail,
		};
		wp.media.view.settings.post = {
			id: appData.postId,
			nonce: appData.nonce,
		};
	}

	if ( wp?.media?.model?.settings ) {
		wp.media.model.settings.post = { id: appData.postId };
	}
}

/**
 * Request the data that the app shell doesn't have.
 *
 * @param {Object}      data   Data from the app shell.
 * @param {AbortSignal} signal Signal to cancel the request with.
 * @return {Promise<Object>} Object with the resulting `status`, and `response`
 *                           or `loginUrl` depending on that.
 */
async function requestAppData( data, signal ) {
	const params = new URL( window.location.href ).searchParams;
	const body = new URLSearchParams();

	for ( const key of [ 'u', 't' ] ) {
		if ( params.get( key ) ) {
			body.set( key, params.get( key ) );
		}
	}

	const response = await window.fetch( data.bootstrapUrl, {
		method: 'POST',
		credentials: 'same-origin',
		body,
		signal,
	} );
	const text = await response.text();

	// What WordPress answers when the plugin is no longer active.
	if ( response.status === 400 && text === '0' ) {
		return { status: 'unavailable' };
	}

	const result = JSON.parse( text );

	if ( result.success ) {
		return { status: 'ready', response: result.data };
	}

	if ( result.data?.code === 'logged_out' ) {
		return { status: 'logged-out', loginUrl: result.data.loginUrl };
	}

	if ( result.data?.code === 'forbidden' ) {
		return { status: 'forbidden' };
	}

	throw new Error( 'Unexpected response' );
}

/**
 * Get the app's data.
 *
 * On a page from the server, everything is there from the start. In an app
 * opened from the app shell, `status` starts as 'connecting' and the data fills
 * in once the site responds. It keeps trying until that happens.
 *
 * @return {Object} Object with:
 *                  - data: Press This data.
 *                  - status: 'ready', 'connecting', 'offline', 'logged-out',
 *                  'forbidden' or 'unavailable'.
 *                  - loginUrl: Where to log in, when logged out.
 *                  - suggestion: Title and content from the site for the
 *                  shared page, once it has responded.
 *                  - retry: Function to try again right away.
 */
export default function useAppData() {
	const [ data, setData ] = useState( getInitialData );
	const [ status, setStatus ] = useState(
		data.isShell ? 'connecting' : 'ready'
	);
	const [ loginUrl, setLoginUrl ] = useState( '' );
	const [ suggestion, setSuggestion ] = useState( null );
	const shellData = useRef( data );
	const attempt = useRef( null );
	const isDone = useRef( ! data.isShell );

	const connect = useCallback( async () => {
		if ( isDone.current ) {
			return;
		}

		// Replace an attempt that may be stuck on a dead connection.
		attempt.current?.cancel();

		const controller = new AbortController();
		const timers = [
			setTimeout( () => {
				setStatus( ( current ) =>
					current === 'connecting' ? 'offline' : current
				);
			}, NOTICE_DELAY ),
			setTimeout( () => controller.abort(), REQUEST_TIMEOUT ),
		];
		const current = {
			cancel() {
				timers.forEach( clearTimeout );
				controller.abort();
			},
		};
		attempt.current = current;

		let result;
		try {
			result = await requestAppData(
				shellData.current,
				controller.signal
			);
		} catch {
			result = { status: 'offline' };
		}

		if ( attempt.current !== current ) {
			return;
		}

		timers.forEach( clearTimeout );
		timers.length = 0;

		if ( result.status === 'offline' ) {
			timers.push( setTimeout( connect, RETRY_DELAY ) );
		} else if ( result.status === 'logged-out' ) {
			setLoginUrl( result.loginUrl );
		} else {
			isDone.current = true;
		}

		if ( result.status === 'unavailable' ) {
			// Without the plugin, nothing else would stop the app from opening.
			removeServiceWorker( shellData.current.serviceWorker );
		}

		if ( result.status === 'ready' ) {
			const { appData, mediaNonces } = result.response;

			applyNonces( appData, mediaNonces );
			// Update the stored copy that this app opened from, or remove it.
			syncServiceWorker( appData.serviceWorker );
			// The editor may have been used already, so leave its title and
			// content alone and hand over the site's version separately.
			setData( ( previous ) => ( {
				...previous,
				...appData,
				isShell: false,
				title: previous.title,
				content: previous.content,
			} ) );
			setSuggestion( {
				title: appData.title,
				content: appData.content,
			} );
		}

		setStatus( result.status );
	}, [] );

	useEffect( () => {
		if ( isDone.current ) {
			return;
		}

		// Covers coming back from the login page and from other apps.
		const handleVisibility = () => {
			if ( document.visibilityState === 'visible' ) {
				connect();
			}
		};

		connect();
		window.addEventListener( 'online', connect );
		document.addEventListener( 'visibilitychange', handleVisibility );

		return () => {
			window.removeEventListener( 'online', connect );
			document.removeEventListener(
				'visibilitychange',
				handleVisibility
			);
			attempt.current?.cancel();
			attempt.current = null;
		};
	}, [ connect ] );

	const retry = useCallback( () => {
		// Hides the notice until the result is known, so that the tap does something.
		setStatus( 'connecting' );
		connect();
	}, [ connect ] );

	return { data, status, loginUrl, suggestion, retry };
}
