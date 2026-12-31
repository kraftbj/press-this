<?php
/**
 * Head tags that make Press This installable as a web app.
 *
 * @package Press_This
 * @since NEXT
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! press_this_is_web_app_enabled() ) {
	return;
}
?>
	<meta name="mobile-web-app-capable" content="yes">
	<meta name="apple-mobile-web-app-capable" content="yes">
	<meta name="apple-mobile-web-app-status-bar-style" content="default">
	<meta name="apple-mobile-web-app-title" content="<?php echo esc_attr( press_this_get_web_app_name( 'short' ) ); ?>">
	<link rel="manifest" href="<?php echo esc_url( rest_url( 'press-this/v1/manifest' ) ); ?>">
