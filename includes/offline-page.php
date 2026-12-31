<?php
/**
 * Page shown by the service worker when Press This can't be reached.
 *
 * Has to work without a connection, so everything is inline. It is stored in
 * the browser as part of the service worker and must not contain personal data.
 *
 * @package Press_This
 * @since NEXT
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<meta name="theme-color" content="#2271b1">
	<title><?php echo esc_html( press_this_get_web_app_name() ); ?></title>
	<style>
		body { margin: 0; padding: 20vh 24px 24px; background: #fff; color: #1e1e1e; font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
		main { max-width: 420px; margin: 0 auto; }
		h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.25; }
		p { margin: 0 0 16px; }
		#link { padding: 12px; background: #f0f0f0; overflow-wrap: anywhere; user-select: all; -webkit-user-select: all; }
		button { min-height: 48px; padding: 0 24px; border: 0; border-radius: 2px; background: #2271b1; color: #fff; font: inherit; cursor: pointer; }
		button:focus-visible { outline: 2px solid #2271b1; outline-offset: 2px; }
	</style>
</head>
<body>
	<main>
		<h1><?php esc_html_e( 'Can&#8217;t connect', 'press-this' ); ?></h1>
		<p><?php esc_html_e( 'Press This couldn&#8217;t reach your site. Check your connection and try again.', 'press-this' ); ?></p>
		<div id="shared" hidden>
			<p><?php esc_html_e( 'The link you shared will be kept when you try again:', 'press-this' ); ?></p>
			<p id="link"></p>
		</div>
		<button type="button" id="retry"><?php esc_html_e( 'Try again', 'press-this' ); ?></button>
		<p id="status" role="status" data-connecting="<?php esc_attr_e( 'Connecting&hellip;', 'press-this' ); ?>"></p>
	</main>
	<script>
		( function () {
			var url = new URL( window.location.href );
			var link = url.searchParams.get( 'u' );
			var status = document.getElementById( 'status' );

			function retry() {
				status.textContent = status.getAttribute( 'data-connecting' );
				// Unique, because browsers can hold a request back behind a stalled one for the same URL.
				url.searchParams.set( 'pt_retry', Date.now() );
				window.location.replace( url.href );
			}

			if ( link ) {
				document.getElementById( 'link' ).textContent = link;
				document.getElementById( 'shared' ).hidden = false;
			}

			document.getElementById( 'retry' ).addEventListener( 'click', retry );
			window.addEventListener( 'online', retry );
		} )();
	</script>
</body>
</html>
