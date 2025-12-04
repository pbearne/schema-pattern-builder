/**
 * WordPress dependencies
 */
import { registerBlockVariation, createBlock } from '@wordpress/blocks';
import { __ } from '@wordpress/i18n';
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { InspectorControls } from '@wordpress/block-editor';
import { useDispatch, useSelect } from '@wordpress/data';
import { PanelBody, SelectControl, TextControl } from '@wordpress/components';
import { useEffect, useMemo } from '@wordpress/element';

function addSchemaAttribute( settings ) {
	return {
		...settings,
		attributes: {
			...settings.attributes,
			schemaType: {
				type: 'string',
				default: '',
			},
			schemaProp: {
				type: 'string',
				default: '',
			},
		},
	};
}

addFilter(
	'blocks.registerBlockType',
	'schema-builder/schema-attributes',
	addSchemaAttribute
);

// Set dynamic List View label for Group blocks to show selected schema type
function addGroupListViewLabel( settings, name ) {
	if ( name !== 'core/group' ) return settings;
	return {
		...settings,
		supports: {
			...settings.supports,
			__experimentalLabel: ( attributes, { context } ) => {
				if ( context === 'list-view' && attributes?.schemaType ) {
					return `Schema: ${ attributes.schemaType }`;
				}
				return undefined;
			},
		},
	};
}

addFilter(
	'blocks.registerBlockType',
	'schema-builder/group-label',
	addGroupListViewLabel
);

// Set List View label for blocks with schemaProp to the cleaned property name
function addPropListViewLabel( settings, name ) {
	// Let the group-specific label handle core/group
	if ( name === 'core/group' ) return settings;
	const existingLabel = settings?.supports?.__experimentalLabel;
	return {
		...settings,
		supports: {
			...settings.supports,
			__experimentalLabel: existingLabel || ( ( attributes, { context } ) => {
				if ( context === 'list-view' && attributes?.schemaProp ) {
					return String( attributes.schemaProp ).replace(/^schema:/, '');
				}
				return undefined;
			} ),
		},
	};
}

addFilter(
	'blocks.registerBlockType',
	'schema-builder/prop-label',
	addPropListViewLabel
);

// Variations (examples)
registerBlockVariation( 'core/group', {
	name: 'schema-builder/job-posting',
	title: __( 'Job Posting', 'schema-builder' ),
	attributes: {
		schemaType: 'JobPosting',
		layout: { type: 'constrained' },
	},
	isActive: ( blockAttributes, variationAttributes ) =>
		blockAttributes.schemaType === variationAttributes.schemaType &&
		blockAttributes.layout?.type === variationAttributes.layout?.type,
} );

registerBlockVariation( 'core/paragraph', {
	name: 'schema-builder/job-posting-description',
	title: __( 'Job Description (itemprop)', 'schema-builder' ),
	attributes: {
		schemaProp: 'description',
	},
	isActive: ( blockAttributes, variationAttributes ) =>
		blockAttributes.schemaProp === variationAttributes.schemaProp,
} );

// Simple "Schema" entry in the inserter that creates a Group wrapper
registerBlockVariation( 'core/group', {
	name: 'schema-builder/schema',
	title: __( 'Schema', 'schema-builder' ),
	description: __( 'Insert a Schema wrapper group and then choose a schema type in the sidebar.', 'schema-builder' ),
	scope: [ 'inserter' ],
	attributes: {
		layout: { type: 'constrained' },
	},
} );

// Add microdata attributes to saved content
addFilter(
	'blocks.getSaveContent.extraProps',
	'schema-builder/microdata-attributes',
	( extraProps, blockType, attributes ) => {
		const props = { ...extraProps };
		// itemprop for any block with schemaProp
		if ( attributes?.schemaProp ) {
			props.itemprop = String( attributes.schemaProp ).replace(/^schema:/, '' );
		}
		// itemscope + itemtype on group when schemaType is set
		if ( blockType?.name === 'core/group' && attributes?.schemaType ) {
			props.itemscope = true;
			props.itemtype = `https://schema.org/${ attributes.schemaType }`;
		}
		return props;
	}
);

// Simple Inspector controls to pick schema type/prop
const withSchemaInspectorControls = createHigherOrderComponent( ( BlockEdit ) => {
	return ( props ) => {
		const { name, attributes, setAttributes, clientId } = props;

		// Data provided by PHP
		const data = window.SchemaBuilderData || {};
		const enabledTypes = Array.isArray( data.enabledTypes ) ? data.enabledTypes : [ ['no schema enabled', ''] ];
		const propertiesByType = data.propertiesByType || {};

		// Build options from enabled types if provided, otherwise from option map keys
		const schemaTypeOptions = useMemo( () => {
			const types = enabledTypes.length
				? enabledTypes
				: Object.keys( propertiesByType );
			return [
				{ label: __( 'None', 'schema-builder' ), value: '' },
				...types.map( ( t ) => ( { label: t, value: t } ) ),
			];
		}, [ enabledTypes, propertiesByType ] );

		// Auto-insert property blocks when a schema is selected on a Group
		const block = useSelect( ( select ) => select( 'core/block-editor' ).getBlock( clientId ), [ clientId ] );
		const { replaceInnerBlocks } = useDispatch( 'core/block-editor' );

		useEffect( () => {
			if ( name !== 'core/group' ) return;
			const type = attributes.schemaType;
			if ( ! type ) return;
			const props = propertiesByType?.[ type ] || [];
			if ( ! props.length ) return;
			const innerCount = block?.innerBlocks?.length || 0;
			if ( innerCount > 0 ) return; // avoid duplicating if user already has content
			// Create a heading placeholder with the schema name, then property blocks with placeholders
			const heading = createBlock( 'core/heading', { content: `PLACEHOLDER::${ type }` } );
			const newBlocks = [ heading, ...props.map( ( prop ) => {
				const clean = String( prop.name ).replace(/^schema:/, '');
				return createBlock( 'core/paragraph', {
					schemaProp: clean,
					placeholder: clean,
				} );
			} ) ];
			replaceInnerBlocks( clientId, newBlocks, false );
		}, [ name, attributes.schemaType, propertiesByType, block, clientId, replaceInnerBlocks ] );

		return (
			<>
				<BlockEdit key="edit" { ...props } />
				<InspectorControls>
					<PanelBody title={ __( 'Schema', 'schema-builder' ) }>
						{ name === 'core/group' ? (
							<SelectControl
								label={ __( 'Item type (schema.org)', 'schema-builder' ) }
								value={ attributes.schemaType }
								onChange={ ( value ) => setAttributes( { schemaType: value } ) }
								options={ schemaTypeOptions }
							/>
						) : (
							<TextControl
								label={ __( 'Item property (itemprop)', 'schema-builder' ) }
								help={ __( 'Example: name, description, url', 'schema-builder' ) }
								value={ attributes.schemaProp }
								onChange={ ( value ) => setAttributes( { schemaProp: value } ) }
							/>
						) }
					</PanelBody>
				</InspectorControls>
			</>
		);
	};
}, 'withSchemaInspectorControls' );

addFilter(
	'editor.BlockEdit',
	'schema-builder/with-inspector-controls',
	withSchemaInspectorControls
);
