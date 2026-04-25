import 'definition-types';

/**
 * Base class for all types.
 */
interface Type {
}

/**
 * Base class for vase types (int, real, ...).
 */
interface BaseType extends Type {
}

/**
 * The string type.
 */
interface StringType extends BaseType {
}

/**
 * The integer type.
 */
interface IntType extends BaseType {
}

/**
 * The real type.
 */
interface RealType extends BaseType {
}

/**
 * The boolean type.
 */
interface BooleanType extends BaseType {
}

/**
 * The void type.
 */
interface VoidType extends BaseType {
}

/**
 * An array of data.
 */
interface ArrayType extends BaseType {
	/**
	 * The type stored in the array.
	 */
	elements: Type;
}

/**
 * Reference of a definition.
 */
interface DefinitionReference extends Type {
	definition: @Definition
}

interface LiteralType extends Type {
}

interface DataType extends Type {
}

interface ExpressionType extends Type {
}

type AddOrSubtractOperator = AddOrSubtractOperator_Add | AddOrSubtractOperator_Subtract;
type AddOrSubtractOperator_Add = '+';
type AddOrSubtractOperator_Subtract = '-';

type MultiplyDivideModuloOperator = MultiplyDivideModuloOperator_Multiply | MultiplyDivideModuloOperator_Divide | MultiplyDivideModuloOperator_Modulo;
type MultiplyDivideModuloOperator_Multiply = '*';
type MultiplyDivideModuloOperator_Divide = '/';
type MultiplyDivideModuloOperator_Modulo = '%';


type ComparisonOperator = ComparisonOperator_GreaterThan | ComparisonOperator_GreaterEqual | ComparisonOperator_Equal | ComparisonOperator_Unequal | ComparisonOperator_LessEqual | ComparisonOperator_LessThan;
type ComparisonOperator_GreaterThan = '>';
type ComparisonOperator_GreaterEqual = '>=';
type ComparisonOperator_Equal = '=';
type ComparisonOperator_Unequal = '!=';
type ComparisonOperator_LessEqual = '<=';
type ComparisonOperator_LessThan = '<';

type Factor = Factor_Yotta | Factor_Zetta | Factor_Exa | Factor_Peta | Factor_Tera | Factor_Giga | Factor_Mega | Factor_Kilo | Factor_Hecto | Factor_Deka | Factor_None | Factor_Deci | Factor_Centi | Factor_Milli | Factor_Micro | Factor_Nano | Factor_Piko | Factor_Femto | Factor_Atto | Factor_Zepto | Factor_Yocto;
type Factor_Yotta = 'Y';
type Factor_Zetta = 'Z';
type Factor_Exa = 'E';
type Factor_Peta = 'P';
type Factor_Tera = 'T';
type Factor_Giga = 'G';
type Factor_Mega = 'M';
type Factor_Kilo = 'k';
type Factor_Hecto = 'h';
type Factor_Deka = 'da';
type Factor_None = 'None';
type Factor_Deci = 'd';
type Factor_Centi = 'c';
type Factor_Milli = 'm';
type Factor_Micro = 'µ';
type Factor_Nano = 'n';
type Factor_Piko = 'p';
type Factor_Femto = 'f';
type Factor_Atto = 'a';
type Factor_Zepto = 'z';
type Factor_Yocto = 'y';
