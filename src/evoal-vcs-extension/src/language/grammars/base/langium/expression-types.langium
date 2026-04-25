import 'types-types';

/**
 * Base class for all expressions.
 */
interface Expression {
}

/**
 * Expressions that read a value.
 */
interface ReadExpression extends Expression {
}

/**
 * Constant expressions.
 */
interface ConstantExpression extends ReadExpression {
}

/**
 * Expressions that write a value.
 */
interface WriteExpression extends Expression {
}

/**
 * An or in the grammar.
 */
interface OrExpression extends ReadExpression {
	/**
	 * All or'ed sub-expressions. 
	 */
	subExpressions: XorExpression[];
}

/**
 * An xor in the grammar
 */
interface XorExpression extends ReadExpression {
	/**
	 * All xor'ed sub-expressions. 
	 */
	subExpressions: AndExpression[];
}

/**
 * An and in the grammar
 */
interface AndExpression extends ReadExpression {
	/**
	 * All and'ed sub-expressions. 
	 */
	subExpressions: NotExpression[]
}

/**
 * A boolean not.
 */
interface NotExpression extends ReadExpression {
	/**
	 * If the value is negated.
	 */
	negated: boolean;

	/**
	 * The value that is (possibly) negated.
	 */
	operand: ComparisonExpression;
}

/**
 * Comparison of values.
 */
interface ComparisonExpression extends ReadExpression {
	/**
	 * The left-hand side of the rule.
	 */
	leftOperand: AddOrSubtractExpression;

	/**
	 * The comparison list.
	 */
	comparison: PartialComparisonExpression[];
}

/**
 * The comparison part of the comparison expression.
 */
interface PartialComparisonExpression extends ReadExpression {
	/**
	 * The comparison operator used.
	 */
	operator: ComparisonOperator;

	/**
	 * The expression to compare to.
	 */
	subExpression: AddOrSubtractExpression
}

/**
 * Addition of substract of values. The structure is:
 * 
 * <pre>
 * leftOperand operators[0] operands[0] ...
 * </pre>
 */
interface AddOrSubtractExpression extends ReadExpression {
	/**
	 * The left-hand side of the expression.
	 */
	leftOperand: MultiplyDivideModuloExpression;
	
	/**
	 * List of operators.
	 */
	operators: AddOrSubtractOperator[];

	/**
	 * List of operands.
	 */
	operands: MultiplyDivideModuloExpression[];
}

/**
 * Multiply/Divide/Module of values.
 */
interface MultiplyDivideModuloExpression extends ReadExpression {
	/**
	 * Left-hand operand.
	 */
	leftOperand: PowerOfExpression;

	/**
	 * List of operators.
	 */
	operators: MultiplyDivideModuloOperator[]

	/**
	 * List of operands.
	 */
	operands: PowerOfExpression[]
}

/**
 * A built-in power expression.
 */
interface PowerOfExpression extends ReadExpression {
	/**
	 * The base of the power.
	 */
	leftOperand: UnaryAddOrSubtractExpression;

	/**
	 * The exponent.
	 */
	rightOperand?: PowerOfExpression;
}

/**
 * An unary add/subtract expression.
 */
interface UnaryAddOrSubtractExpression extends ReadExpression {
	/**
	 * The operators (list of + and -).
	 */
	operators: AddOrSubtractOperator[];

	/**
	 * The sub expression.
	 */
	subExpression: ReadExpression
}

/**
 * A literal
 */
interface Literal extends ConstantExpression {
}

/**
 * A number literal.
 */
interface NumberLiteral extends Literal {
	/**
	 * A possible factor.
	 */
	factor : Factor;
}

/**
 * A real literal.
 */
interface RealLiteral extends NumberLiteral {
	/**
	 * The literal.
	 */
	literal : number;
}

/**
 * An integer literal.
 */
interface IntegerLiteral extends NumberLiteral {
	/**
	 * The literal.
	 */
	literal : number;
}

/**
 * A string literal.
 */
interface StringLiteral extends Literal {
	/**
	 * The literal.
	 */
	literal : string;
}

/**
 * A boolean literal.
 */
interface BooleanLiteral extends Literal {
	/**
	 * The literal.
	 */
	literal : boolean;
}

/**
 * An instance literal.
 */
interface Instance extends Literal {
	/**
	 * The class definition of the instance.
	 */
	definition : @ClassDefinition;

	/**
	 * The attributes specified.
	 */
	attributes : Attribute[];
}

/**
 * An attribute (name to value binding) in an instance literal.
 */
interface Attribute {
	/**
	 * The attribute definition.
	 */
	definition : @AttributeDefinition;

	/**
	 * The value.
	 */
	value : Expression;
}

/**
 * A reference to a value-like object.
 */
interface ValueReference extends ConstantExpression {
}

/**
 * Reference to an attribute
 */
interface AttributeReference extends ReadExpression {
	/**
	 * Reference to the instance itself.
	 */
    self : SelfReference;

	/**
	 * Chain of references.
	 */
    chain : ValueDefinitionReference [];
}

/**
 * A reference to an object itself.
 */
interface SelfReference extends ValueReference {
}

/**
 * Reference to a value definition.
 */
interface ValueDefinitionReference extends ValueReference {
	/**
	 * The value definition.
	 */
	definition : @ValueDefinition;
}

/*
isEnumLiteralReference() : Boolean[1] {
	annotation _'http://www.eclipse.org/emf/2002/GenModel'(body = 'return this.getDefinition() instanceof <%de.evoal.languages.model.base.definitions.LiteralDefinition%>;');
}
operation isAttributeReference() : Boolean[1] {
	annotation _'http://www.eclipse.org/emf/2002/GenModel'(body = 'return this.getDefinition() instanceof <%de.evoal.languages.model.base.definitions.AttributeDefinition%>;\n');
}
*/

/**
 * Reference of an attribute.
 */
interface AttributeDefinitionReference extends ValueDefinitionReference {
}

/**
 * Reference of a literal.
 */
interface LiteralDefinitionReference extends ValueDefinitionReference {
}

/**
 * Reference of a type definition.
 */
interface TypeDefinitionReference extends ValueReference {
	/**
	 * The referenced type definition.
	 */
	definition?: @TypeDefinition
}

/**
 * A reference within the configuration tree.
 */
interface ConfigurationReference extends ValueReference {
	/**
	 * The reference to resolve.
	 */
	reference : string;
}

/**
 * An array (Array is a reserved word).
 */
interface List extends ReadExpression {
	/**
	 * The elements of the array.
	 */
	values: ReadExpression[];
}

/**
 * Parantheses.
 */
interface Parantheses extends ReadExpression {
	/**
	 * The paranthesed expression.
	 */
	subExpression: Expression;
}

/**
 * A call expression.
 */
interface Call extends ReadExpression {
	/**
	 * The called function.
	 */
	function: @FunctionDefinition;

	/**
	 * The parameter values.
	 */
	parameters: Expression[];
}


//interface EnumLiteralDefinitionReference extends ValueReference {
//	definition?: @EnumLiteralDefinition
//}
