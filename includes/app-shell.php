<?php
/**
 * App shell: the editor page that the service worker keeps on the device.
 *
 * Included by WP_Press_This_Plugin::get_app_shell(). Must not contain anything
 * about the current user or post.
 *
 * @package Press_This
 * @since NEXT
 *
 * @var array $press_this_shell_data Data for the React app.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

require_once __DIR__ . '/class-press-this-assets.php';

$press_this_assets = new Press_This_Assets( dirname( __DIR__ ) . '/press-this-plugin.php' );
$press_this_assets->register_assets();

// Core skips this when it already ran, but the scripts were reset since.
unset( $GLOBALS['wp_actions']['wp_enqueue_media'] );
wp_enqueue_media();

wp_localize_script(
	'press-this-editor',
	'pressThisEditorSettings',
	array( 'scriptDebug' => defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG )
);

$press_this_body_class = 'wp-admin wp-core-ui press-this press-this-gutenberg admin-color-modern' . ( is_rtl() ? ' rtl' : '' );
?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="utf-8">
	<meta name="viewport" content="width=device-width, initial-scale=1">
	<?php require __DIR__ . '/web-app-tags.php'; ?>
	<meta name="theme-color" content="#2271b1">
	<link rel="apple-touch-icon" href="<?php echo esc_url( plugins_url( 'assets/icon-180.png', __DIR__ ) ); ?>">
	<title><?php esc_html_e( 'Press This!', 'press-this' ); ?></title>
	<script>
		<?php // phpcs:ignore VariableAnalysis.CodeAnalysis.VariableAnalysis.UndefinedVariable -- Set by the including method. ?>
		window.pressThisData = <?php echo wp_json_encode( $press_this_shell_data, JSON_HEX_TAG | JSON_UNESCAPED_SLASHES ); ?>;
		var ajaxurl = <?php echo wp_json_encode( admin_url( 'admin-ajax.php', 'relative' ) ); ?>,
			pagenow = 'press-this',
			typenow = 'post',
			adminpage = 'press-this-php',
			isRtl = <?php echo (int) is_rtl(); ?>;
	</script>
	<?php wp_print_styles( array( 'media-views', 'press-this-editor', 'press-this-legacy' ) ); ?>
</head>
<body class="<?php echo esc_attr( $press_this_body_class ); ?>">
	<div id="press-this-app"></div>
	<?php
	wp_print_media_templates();

	// Queued so that the import map includes the modules that core's scripts load on demand.
	wp_enqueue_script( 'media-editor' );
	wp_enqueue_script( 'press-this-editor' );
	wp_script_modules()->print_import_map();
	wp_scripts()->do_items();
	?>
</body>
</html>
