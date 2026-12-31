<?php
/**
 * Tests for standalone plugin functions.
 *
 * @package Press_This_Plugin
 */

use WorDBless\BaseTestCase;

/**
 * Test case for standalone functions in press-this-plugin.php.
 */
class Test_Press_This_Plugin_Functions extends BaseTestCase {

	/**
	 * Editor user ID.
	 *
	 * @var int
	 */
	private $editor_user_id;

	/**
	 * Subscriber user ID.
	 *
	 * @var int
	 */
	private $subscriber_user_id;

	/**
	 * Set up before each test.
	 */
	public function set_up() {
		parent::set_up();

		if ( ! class_exists( 'WP_Press_This_Plugin' ) ) {
			require_once dirname( dirname( __DIR__ ) ) . '/class-wp-press-this-plugin.php';
		}

		$this->editor_user_id = wp_insert_user(
			array(
				'user_login' => 'func_editor_' . wp_generate_password( 6, false ),
				'user_pass'  => wp_generate_password(),
				'user_email' => 'func_editor_' . wp_generate_password( 6, false ) . '@example.com',
				'role'       => 'editor',
			)
		);

		$this->subscriber_user_id = wp_insert_user(
			array(
				'user_login' => 'func_sub_' . wp_generate_password( 6, false ),
				'user_pass'  => wp_generate_password(),
				'user_email' => 'func_sub_' . wp_generate_password( 6, false ) . '@example.com',
				'role'       => 'subscriber',
			)
		);
	}

	/**
	 * Tear down after each test.
	 */
	public function tear_down() {
		parent::tear_down();
		remove_all_filters( 'press_this_enable_url_proxy' );
		remove_all_filters( 'press_this_enable_web_app' );
		remove_all_filters( 'press_this_web_app_name' );
		remove_all_filters( 'pre_option_blogname' );
		remove_all_filters( 'press_this_sideload_allowed_types' );
		remove_all_filters( 'press_this_sideload_max_size' );
		press_this_http_request_context( false );
	}

	/**
	 * Test is_compatible returns true for current WP version.
	 */
	public function test_is_compatible_returns_true() {
		$this->assertTrue( press_this_is_compatible() );
	}

	/**
	 * Test proxy is disabled by default.
	 */
	public function test_proxy_disabled_by_default() {
		$this->assertFalse( press_this_is_proxy_enabled() );
	}

	/**
	 * Test proxy can be enabled via filter.
	 */
	public function test_proxy_enabled_via_filter() {
		add_filter( 'press_this_enable_url_proxy', '__return_true' );
		$this->assertTrue( press_this_is_proxy_enabled() );
	}

	/**
	 * Test the web app name includes the site name.
	 */
	public function test_web_app_name() {
		$site_name = 'Tom &amp; Jerry';
		add_filter(
			'pre_option_blogname',
			function () use ( &$site_name ) {
				return $site_name;
			}
		);

		$manifest = press_this_rest_manifest()->get_data();
		$this->assertSame( 'Press This: Tom & Jerry', $manifest['name'] );
		$this->assertSame( 'Tom & Jerry', $manifest['short_name'] );

		$site_name = '';
		$this->assertSame( 'Press This', press_this_get_web_app_name() );
		$this->assertSame( 'Press This', press_this_get_web_app_name( 'short' ) );
	}

	/**
	 * Test the web app name can be filtered.
	 */
	public function test_web_app_name_filter() {
		add_filter(
			'press_this_web_app_name',
			function ( $name, $context ) {
				return 'short' === $context ? 'Mine' : $name;
			},
			10,
			2
		);

		$this->assertSame( 'Mine', press_this_get_web_app_name( 'short' ) );
		$this->assertStringStartsWith( 'Press This', press_this_get_web_app_name() );
	}

	/**
	 * Test the service worker script carries its settings and is stable.
	 */
	public function test_service_worker_script() {
		$script = press_this_get_service_worker_script();

		$this->assertSame( 1, preg_match( '/^const pressThisWorker = (\{.*\});$/m', $script, $matches ) );

		$config = json_decode( $matches[1], true );

		$this->assertSame( wp_parse_url( admin_url( 'press-this.php' ), PHP_URL_PATH ), $config['path'] );
		$this->assertStringContainsString( 'id="retry"', $config['offlineHtml'] );
		$this->assertStringContainsString( "addEventListener( 'fetch'", $script );
		$this->assertSame( $script, press_this_get_service_worker_script(), 'A changing script would reinstall on every check.' );
	}

	/**
	 * The app shell is stored on the device, so it must not hold anything personal.
	 */
	public function test_app_shell_has_no_user_data() {
		$user_id = wp_insert_user(
			array(
				'user_login' => 'shell_user_name',
				'user_pass'  => 'password',
				'user_email' => 'shell_user@example.com',
				'role'       => 'editor',
			)
		);
		wp_set_current_user( $user_id );
		$nonce = wp_create_nonce( 'wp_rest' );
		$shell = press_this_get_app_shell();

		$this->assertStringContainsString( '"isShell":true', $shell['html'] );
		$this->assertStringContainsString( 'id="press-this-app"', $shell['html'] );
		$this->assertStringNotContainsString( $nonce, $shell['html'] );
		$this->assertStringNotContainsString( 'shell_user', $shell['html'] );
		$this->assertStringNotContainsString( 'restNonce', $shell['html'] );
		$this->assertSame( $user_id, get_current_user_id(), 'The user should be restored.' );
		$this->assertSame( $nonce, wp_create_nonce( 'wp_rest' ), 'Nonces should be back to normal.' );
	}

	/**
	 * The service worker needs every file the app shell loads.
	 */
	public function test_app_shell_lists_its_assets() {
		$shell = press_this_get_app_shell();

		$this->assertNotEmpty( preg_grep( '#/wp-includes/js/dist/block-editor#', $shell['assets'] ) );
		$this->assertNotEmpty( preg_grep( '#\.css#', $shell['assets'] ) );
		foreach ( $shell['assets'] as $url ) {
			$this->assertStringStartsWith( 'http', $url );
			$this->assertStringNotContainsString( '&#038;', $url );
		}
	}

	/**
	 * Blocks from plugins need scripts that the app shell doesn't load.
	 */
	public function test_app_shell_is_off_with_custom_blocks() {
		$add_block = function ( $blocks ) {
			$blocks[] = 'my-plugin/block';
			return $blocks;
		};

		$this->assertTrue( press_this_is_instant_launch_enabled() );

		add_filter( 'press_this_allowed_blocks', $add_block );
		$enabled = press_this_is_instant_launch_enabled();
		$script  = press_this_get_service_worker_script();
		remove_filter( 'press_this_allowed_blocks', $add_block );

		$this->assertFalse( $enabled );
		$this->assertStringContainsString( '"shell":null', $script );
	}

	/**
	 * Files on another host can't be stored reliably.
	 */
	public function test_app_shell_is_off_with_files_on_another_host() {
		$use_cdn = function ( $src ) {
			return str_replace( home_url(), 'https://cdn.example.net', $src );
		};

		add_filter( 'script_loader_src', $use_cdn );
		$shell = press_this_get_app_shell();
		remove_filter( 'script_loader_src', $use_cdn );

		$this->assertNull( $shell );
	}

	/**
	 * The app shell can be turned off with a filter.
	 */
	public function test_instant_launch_filter() {
		add_filter( 'press_this_enable_instant_launch', '__return_false' );
		$shell = press_this_get_app_shell();
		remove_filter( 'press_this_enable_instant_launch', '__return_false' );

		$this->assertNull( $shell );
	}

	/**
	 * Test the service worker removes itself when web app support is disabled.
	 */
	public function test_service_worker_script_unregisters_when_disabled() {
		add_filter( 'press_this_enable_web_app', '__return_false' );

		$script = press_this_get_service_worker_script();

		$this->assertStringContainsString( 'self.registration.unregister()', $script );
		$this->assertStringNotContainsString( "'fetch'", $script );
	}

	/**
	 * Test get_editor_url without URL parameter.
	 */
	public function test_get_editor_url_without_url() {
		$url = press_this_get_editor_url();
		$this->assertStringContainsString( 'press-this.php', $url );
		$this->assertStringNotContainsString( 'u=', $url );
	}

	/**
	 * Test get_editor_url with URL parameter.
	 */
	public function test_get_editor_url_with_url() {
		$url = press_this_get_editor_url( 'https://example.com/article' );
		$this->assertStringContainsString( 'press-this.php', $url );
		$this->assertStringContainsString( 'u=', $url );
		$this->assertStringContainsString( 'example.com', $url );
	}

	/**
	 * Test get_shortcut_link returns a string.
	 */
	public function test_get_shortcut_link_returns_string() {
		$link = press_this_get_shortcut_link();
		$this->assertIsString( $link );
	}

	/**
	 * Test get_shortcut_link strips whitespace characters.
	 */
	public function test_get_shortcut_link_no_whitespace() {
		$link = press_this_get_shortcut_link();
		if ( ! empty( $link ) ) {
			$this->assertStringNotContainsString( "\n", $link );
			$this->assertStringNotContainsString( "\r", $link );
			$this->assertStringNotContainsString( "\t", $link );
		}
	}

	/**
	 * Test tool_box renders for capable user.
	 */
	public function test_tool_box_renders_for_editor() {
		wp_set_current_user( $this->editor_user_id );

		ob_start();
		press_this_tool_box();
		$output = ob_get_clean();

		$this->assertStringContainsString( 'Press This', $output );
		$this->assertStringContainsString( 'pressthis', $output );
	}

	/**
	 * Test tool_box is hidden for subscriber.
	 */
	public function test_tool_box_hidden_for_subscriber() {
		wp_set_current_user( $this->subscriber_user_id );

		ob_start();
		press_this_tool_box();
		$output = ob_get_clean();

		$this->assertEmpty( $output );
	}

	/**
	 * Test sideload allowed types defaults.
	 */
	public function test_sideload_allowed_types_defaults() {
		$types = press_this_get_sideload_allowed_types();

		$this->assertContains( 'image/jpeg', $types );
		$this->assertContains( 'image/png', $types );
		$this->assertContains( 'image/gif', $types );
		$this->assertContains( 'image/webp', $types );
	}

	/**
	 * Test sideload allowed types can be filtered.
	 */
	public function test_sideload_allowed_types_filter() {
		add_filter(
			'press_this_sideload_allowed_types',
			function () {
				return array( 'image/svg+xml' );
			}
		);

		$types = press_this_get_sideload_allowed_types();
		$this->assertEquals( array( 'image/svg+xml' ), $types );
	}

	/**
	 * Test sideload max size defaults to 10MB.
	 */
	public function test_sideload_max_size_default() {
		$max = press_this_get_sideload_max_size();
		$this->assertEquals( 10 * 1024 * 1024, $max );
	}

	/**
	 * Test sideload max size can be filtered.
	 */
	public function test_sideload_max_size_filter() {
		add_filter(
			'press_this_sideload_max_size',
			function () {
				return 5 * 1024 * 1024;
			}
		);

		$max = press_this_get_sideload_max_size();
		$this->assertEquals( 5 * 1024 * 1024, $max );
	}

	/**
	 * Test HTTP context starts as false.
	 */
	public function test_http_context_default_false() {
		press_this_http_request_context( false );
		$this->assertFalse( press_this_http_request_context() );
	}

	/**
	 * Test HTTP context can be enabled.
	 */
	public function test_http_context_enable() {
		press_this_http_request_context( true );
		$this->assertTrue( press_this_http_request_context() );
		press_this_http_request_context( false );
	}

	/**
	 * Test HTTP context can be disabled.
	 */
	public function test_http_context_disable() {
		press_this_http_request_context( true );
		press_this_http_request_context( false );
		$this->assertFalse( press_this_http_request_context() );
	}

	/**
	 * Test HTTP context query with null.
	 */
	public function test_http_context_query_null() {
		press_this_http_request_context( true );
		$result = press_this_http_request_context( null );
		$this->assertTrue( $result );
		press_this_http_request_context( false );
	}

	/**
	 * Test validate_url_for_proxy blocks localhost.
	 */
	public function test_validate_url_blocks_localhost() {
		$result = press_this_validate_url_for_proxy( 'http://localhost/admin' );
		$this->assertInstanceOf( 'WP_Error', $result );
	}

	/**
	 * Test validate_url_for_proxy blocks private IPs.
	 */
	public function test_validate_url_blocks_private_ips() {
		$private_urls = array(
			'http://10.0.0.1/page',
			'http://172.16.0.1/page',
			'http://192.168.1.1/page',
		);

		foreach ( $private_urls as $url ) {
			$result = press_this_validate_url_for_proxy( $url );
			$this->assertInstanceOf( 'WP_Error', $result, "Should block: $url" );
		}
	}

	/**
	 * Test validate_url_for_proxy rejects non-HTTP schemes.
	 */
	public function test_validate_url_rejects_non_http() {
		$result = press_this_validate_url_for_proxy( 'ftp://example.com/file' );
		$this->assertInstanceOf( 'WP_Error', $result );
		$this->assertEquals( 'press_this_invalid_scheme', $result->get_error_code() );
	}

	/**
	 * Test is_localhost detects various patterns.
	 */
	public function test_is_localhost_patterns() {
		$this->assertTrue( press_this_is_localhost( 'localhost' ) );
		$this->assertTrue( press_this_is_localhost( '127.0.0.1' ) );
		$this->assertTrue( press_this_is_localhost( '::1' ) );
		$this->assertTrue( press_this_is_localhost( '127.0.0.2' ) );
		$this->assertFalse( press_this_is_localhost( 'example.com' ) );
	}

	/**
	 * Test is_private_ip detects private ranges.
	 */
	public function test_is_private_ip() {
		$this->assertTrue( press_this_is_private_ip( '10.0.0.1' ) );
		$this->assertTrue( press_this_is_private_ip( '192.168.1.1' ) );
		$this->assertTrue( press_this_is_private_ip( '172.16.0.1' ) );
		$this->assertTrue( press_this_is_private_ip( '127.0.0.1' ) );
		$this->assertTrue( press_this_is_private_ip( 'invalid' ) );
	}

	/**
	 * Test validate_http_request_ip only blocks during context.
	 */
	public function test_validate_http_request_ip_respects_context() {
		press_this_http_request_context( false );
		$result = press_this_validate_http_request_ip( false, array(), 'http://localhost/test' );
		$this->assertFalse( $result );

		press_this_http_request_context( true );
		$result = press_this_validate_http_request_ip( false, array(), 'http://localhost/test' );
		$this->assertInstanceOf( 'WP_Error', $result );
		press_this_http_request_context( false );
	}

	/**
	 * Test validate_http_request_ip passes through when preempt is not false.
	 */
	public function test_validate_http_request_ip_passes_preempt() {
		press_this_http_request_context( true );
		$preempt = array( 'body' => 'already handled' );
		$result  = press_this_validate_http_request_ip( $preempt, array(), 'http://localhost/test' );
		$this->assertEquals( $preempt, $result );
		press_this_http_request_context( false );
	}

	/**
	 * Test validate_http_request_ip blocks empty host.
	 */
	public function test_validate_http_request_ip_blocks_empty_host() {
		press_this_http_request_context( true );
		$result = press_this_validate_http_request_ip( false, array(), '/relative-only' );
		$this->assertInstanceOf( 'WP_Error', $result );
		press_this_http_request_context( false );
	}

	/**
	 * Test get_localhost_patterns returns expected patterns.
	 */
	public function test_get_localhost_patterns() {
		$patterns = press_this_get_localhost_patterns();
		$this->assertContains( 'localhost', $patterns );
		$this->assertContains( '127.0.0.1', $patterns );
		$this->assertContains( '::1', $patterns );
		$this->assertContains( '0.0.0.0', $patterns );
	}
}
