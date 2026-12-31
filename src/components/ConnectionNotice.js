/**
 * Connection Notice Component
 *
 * Tells the user why saving isn't possible yet in an app that opened without
 * waiting for the site.
 *
 * @package
 */

/**
 * WordPress dependencies
 */
import { Notice } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

/**
 * Connection Notice component.
 *
 * @param {Object}     props          Component props.
 * @param {string}     props.status   Connection status from useAppData().
 * @param {string}     props.loginUrl Where to log in, when logged out.
 * @param {() => void} props.onRetry  Callback to try again.
 * @return {JSX.Element|null} Notice, or null if there is nothing to tell.
 */
export default function ConnectionNotice( { status, loginUrl, onRetry } ) {
	const notices = {
		offline: {
			message: __(
				'Can’t connect to your site. You can keep writing, and save once you’re connected. Until then, don’t close Press This.',
				'press-this'
			),
			actions: [
				{ label: __( 'Try again', 'press-this' ), onClick: onRetry },
			],
		},
		'logged-out': {
			message: __(
				'You’re logged out. Log in, then come back here to save.',
				'press-this'
			),
			actions: [
				{
					label: __( 'Log in', 'press-this' ),
					// A new window, so that anything written so far is kept.
					onClick: () => window.open( loginUrl, '_blank' ),
				},
				{ label: __( 'Try again', 'press-this' ), onClick: onRetry },
			],
		},
		forbidden: {
			message: __(
				'Sorry, you are not allowed to create posts as this user.',
				'press-this'
			),
		},
		unavailable: {
			message: __(
				'Press This is no longer available on this site, so this post can’t be saved.',
				'press-this'
			),
		},
	};
	const notice = notices[ status ];

	if ( ! notice ) {
		return null;
	}

	return (
		<Notice
			className="press-this-connection-notice"
			status="warning"
			isDismissible={ false }
			actions={ notice.actions || [] }
		>
			{ notice.message }
		</Notice>
	);
}
