grammar DataDescriptionLanguage 

import '../../base/langium/evoal-base-language'
import '../../base/langium/types-types'

import 'data-description-types';

/**
 * Entry rule that defines the main structure of the data description model (an entire file).
 */
entry DataDescriptionModelRule returns DataDescriptionModule:
    ModuleRule '{'
        ('types' ':' (types+=DataTypeDefinitionRule )* )?
        ('data' ':' (descriptions+=DataDescriptionRule )* )?
        ('constraints' ':' (constraints+=StatementRule )* )?
    '}'  
;

/**
 * The scale of a data type, which can be nominal, ordinal, cardinal, or quotient.
 */
ScaleType returns ScaleType:
    ScaleType_Nominal | ScaleType_Ordinal | ScaleType_Cardinal | ScaleType_Quotient
;

/**
 * Nominal scale represents categories without any inherent order (e.g., colors, types of fruit).
 * It just allows comparison for equality (e.g., "red" is equal to "red", but "red" is not equal to "blue").
 */
ScaleType_Nominal returns ScaleType_Nominal: 'nominal' ;

/**
 * Ordinal scale represents categories with a specific order (e.g., small, medium, large).
 * It allows comparison for equality and order (e.g., "medium" is greater than "small").
 */
ScaleType_Ordinal returns ScaleType_Ordinal: 'ordinal' ;

/**
 * Quotient scale represents quantities that can be measured but do not have a true zero point.
 * It allows comparison for equality, order, and addition (e.g., "10°C" + "5 °C" = "15°C").
 */
ScaleType_Quotient returns ScaleType_Quotient: 'quotient' ;

/**
 * Cardinal scale represents quantities that can be measured and have a true zero point (e.g.,
 *   height, weight). It allows comparison for equality and order, and calculating ratios.
 */
ScaleType_Cardinal returns ScaleType_Cardinal: 'cardinal' ;

/**
 * The representation type of a data description, which can be real, integer, boolean, or string.
 */
RepresentationType returns RepresentationType:
    RepresentationType_Real | RepresentationType_Integer | RepresentationType_Boolean | RepresentationType_String
;
/**
 * Boolean representation type represents true/false values.
 */
RepresentationType_Boolean returns RepresentationType_Boolean: 'boolean' ;

/**
 * Integer representation type represents whole numbers (e.g., -1, 0, 1, 2).
 */
RepresentationType_Integer returns RepresentationType_Integer: 'integer' ;

/**
 * Real representation type represents real numbers (e.g., -1.5, 0.0, 3.14).
 */
RepresentationType_Real returns RepresentationType_Real: 'real' ;

/**
 * String representation type represents text values.
 */
RepresentationType_String returns RepresentationType_String: 'string' ;

/**
 * Data type definitions, which can be either base types or enumerations.
 */
DataTypeDefinitionRule returns DataTypeDefinition:
    BaseDataTypeTypeDefinitionRule | EnumTypeDefinitionRule 
;

/**
 * Base data type definition represents a basic data type with an optional scale and constraints.
 */
BaseDataTypeTypeDefinitionRule returns DataTypeTypeDefinition:
    (constraints+=ConstraintRule )* scale=ScaleType  'type' name=StringOrId  ('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

/**
 * Enumeration type definition represents a data type that consists of a fixed set of literals, with an optional scale and constraints.
 */
EnumTypeDefinitionRule returns EnumDefinition:
    (constraints+=ConstraintRule )* scale=ScaleType  'enum' name=StringOrId  '(' literals+=EnumLiteralRule  (',' literals+=EnumLiteralRule  )* ')' ('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

/**
 * A data description represents a specific data element, which can be based on a type definition or
 *   an instance of a class, and can have its own constraints.
 */
DataDescriptionRule returns DataDescription:
    TypedBaseDataDescriptionRule | UntypedBaseDataDescriptionRule | StructuredDataDescriptionRule 
;

/**
 * Data description based on a type definition.
 */
TypedBaseDataDescriptionRule returns TypedBaseDataDescription:
    (constraints+=ConstraintRule )* representation=RepresentationType  'data' name=StringOrId  'of' (('type' ^type=[DataTypeTypeDefinition:QualifiedName ] ) | ('enum' ^type=[EnumDefinition:QualifiedName ] ) )('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

/**
 * Data description without a type definition, which directly specifies the representation and
 *   optional scale and constraints.
 */
UntypedBaseDataDescriptionRule returns UntypedBaseDataDescription:
    (constraints+=ConstraintRule )* (scale=ScaleType )? representation=RepresentationType  'data' name=StringOrId  ('with' 'constraints' ':' (constraints+=StatementRule )* )? ';'  
;

/**
 * Structured data description represents a data element that is an instance of a class, which can
 *   have its own constraints.
 */
StructuredDataDescriptionRule returns StructuredDataDescription:
    (constraints+=ConstraintRule )* 'data' name=StringOrId  'of' 'instance' ^type=[ClassDefinition:QualifiedName ] ';'  
;

/**
 * A statement rule represents a single statement in the language.
 */
StatementRule returns Expression:
    ExpressionRule ';'  
;