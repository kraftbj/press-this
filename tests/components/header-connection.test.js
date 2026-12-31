/**
 * Header — saving is unavailable until the site has responded.
 *
 * @package
 */

import { readFileSync } from 'fs';
import path from 'path';

test( 'every save control waits for the site', () => {
	const source = readFileSync(
		path.resolve( __dirname, '../../src/components/Header.js' ),
		'utf8'
	);

	expect(
		source.match( /disabled=\{ isSaving \|\| ! isReady \}/g )
	).toHaveLength( 3 );
	expect( source ).not.toMatch( /disabled=\{ isSaving \}/ );
} );
