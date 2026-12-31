/**
 * useAppData tests
 *
 * @package
 */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

import useAppData from '../../src/hooks/use-app-data';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock( '@wordpress/element', async () => await vi.importActual( 'react' ) );

const respond = ( body, status = 200 ) => ( {
	status,
	text: async () =>
		typeof body === 'string' ? body : JSON.stringify( body ),
} );

const success = respond( {
	success: true,
	data: {
		appData: {
			postId: 7,
			title: 'From site',
			content: '<!-- wp:paragraph --><p>x</p><!-- /wp:paragraph -->',
			restNonce: 'rest',
			nonce: 'post',
		},
		mediaNonces: {
			upload: 'up',
			sendToEditor: 'a',
			setAttachmentThumbnail: 'b',
		},
	},
} );

describe( 'useAppData', () => {
	let root;
	let result;

	function Test() {
		result = useAppData();
		return null;
	}

	const render = async () => {
		root = createRoot( document.createElement( 'div' ) );
		await act( async () => root.render( <Test /> ) );
	};

	beforeEach( () => {
		vi.useFakeTimers( { toFake: [ 'setTimeout', 'clearTimeout' ] } );
		window.history.replaceState(
			null,
			'',
			'/?u=https%3A%2F%2Fa.test%2F&t=Shared'
		);
		window.pressThisData = { isShell: true, bootstrapUrl: '/bootstrap' };
		window.fetch = vi.fn( async () => success );
	} );

	afterEach( async () => {
		await act( async () => root.unmount() );
		vi.useRealTimers();
		delete window.pressThisData;
		delete window._wpPluploadSettings;
	} );

	test( 'does not connect on a page from the server', async () => {
		window.pressThisData = { postId: 3, title: 'Hi' };
		await render();

		expect( result.status ).toBe( 'ready' );
		expect( result.data.title ).toBe( 'Hi' );
		expect( window.fetch ).not.toHaveBeenCalled();
	} );

	test( 'uses the shared page right away', async () => {
		window.fetch = vi.fn( () => new Promise( () => {} ) );
		await render();

		expect( result.status ).toBe( 'connecting' );
		expect( result.data.title ).toBe( 'Shared' );
		expect( result.data.sourceUrl ).toBe( 'https://a.test/' );
	} );

	test( 'ignores a shared URL that is not a web page', async () => {
		window.history.replaceState( null, '', '/?u=javascript%3Aalert(1)' );
		await render();

		expect( result.data.sourceUrl ).toBe( '' );
	} );

	test( 'fills in data and nonces without replacing the title', async () => {
		window._wpPluploadSettings = {
			defaults: { multipart_params: { _wpnonce: 'old' } },
		};
		await render();

		expect( result.status ).toBe( 'ready' );
		expect( result.data.postId ).toBe( 7 );
		expect( result.data.title ).toBe( 'Shared' );
		expect( result.suggestion.title ).toBe( 'From site' );
		expect(
			window._wpPluploadSettings.defaults.multipart_params._wpnonce
		).toBe( 'up' );
		expect( window.fetch.mock.calls[ 0 ][ 1 ].body.toString() ).toBe(
			'u=https%3A%2F%2Fa.test%2F&t=Shared'
		);
	} );

	test( 'tells the user about a stalled connection, and keeps waiting', async () => {
		let resolve;
		window.fetch = vi.fn( () => new Promise( ( r ) => ( resolve = r ) ) );
		await render();
		await act( async () => vi.advanceTimersByTime( 6000 ) );
		expect( result.status ).toBe( 'offline' );

		await act( async () => resolve( success ) );
		expect( result.status ).toBe( 'ready' );
		expect( window.fetch ).toHaveBeenCalledTimes( 1 );
	} );

	test( 'tries again after a failure and when back online', async () => {
		window.fetch.mockRejectedValue( new Error( 'offline' ) );
		await render();
		expect( result.status ).toBe( 'offline' );

		await act( async () => {
			vi.advanceTimersByTime( 10000 );
		} );
		expect( window.fetch ).toHaveBeenCalledTimes( 2 );

		window.fetch.mockResolvedValue( success );
		await act( async () => window.dispatchEvent( new Event( 'online' ) ) );
		expect( result.status ).toBe( 'ready' );

		await act( async () => {
			vi.advanceTimersByTime( 60000 );
		} );
		expect( window.fetch ).toHaveBeenCalledTimes( 3 );
	} );

	test( 'offers to log in, then connects', async () => {
		window.fetch.mockResolvedValue(
			respond(
				{
					success: false,
					data: { code: 'logged_out', loginUrl: '/login' },
				},
				401
			)
		);
		await render();
		expect( result.status ).toBe( 'logged-out' );
		expect( result.loginUrl ).toBe( '/login' );

		window.fetch.mockResolvedValue( success );
		await act( async () => result.retry() );
		expect( result.status ).toBe( 'ready' );
	} );

	test( 'stops when the plugin is gone', async () => {
		window.fetch.mockResolvedValue( respond( '0', 400 ) );
		await render();

		expect( result.status ).toBe( 'unavailable' );
	} );
} );
